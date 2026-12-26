import asyncio
import base64
import json
import os
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import http_ece
import pytest
import pywebpush
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import HTTPException
from telethon import errors, types

from app import connections as module
from app import news as news_module
from app.accounts import AccountStore, Credentials
from app.connections import Connections
from app.failures import telegram
from app.messages import Message, is_start
from app.news import INSTRUCTIONS, NewsStore
from app.push import Pusher
from app.telegram import News, TelegramGateway
from tests.conftest import HEADERS, sign_in
from tests.test_accounts import make_settings


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


class Browser:
    """A phone's side of web push: its address, its keys and what it can read."""

    def __init__(self, name="phone"):
        self.private = ec.generate_private_key(ec.SECP256R1())
        self.auth = os.urandom(16)
        public = self.private.public_key().public_bytes(
            Encoding.X962, PublicFormat.UncompressedPoint
        )
        self.subscription = {
            "endpoint": f"https://fcm.googleapis.com/fcm/send/{name}",
            "keys": {"p256dh": b64(public), "auth": b64(self.auth)},
        }

    def read(self, data):
        return json.loads(http_ece.decrypt(data, private_key=self.private, auth_secret=self.auth))


@pytest.fixture
def posted(monkeypatch):
    """What reaches the push services."""
    calls = SimpleNamespace(items=[], status=201)

    def post(url, data=None, headers=None, **_):
        calls.items.append((url, data, headers))
        return SimpleNamespace(status_code=calls.status, reason="", text="", headers={})

    monkeypatch.setattr(pywebpush.requests, "post", post)
    return calls


def test_only_a_signed_in_browser_can_register(client):
    phone = Browser().subscription
    assert client.post("/api/push/devices", json=phone, headers=HEADERS).status_code == 401
    sign_in(client)
    assert client.post("/api/push/devices", json=phone).status_code == 403
    assert client.post("/api/push/devices", json=phone, headers=HEADERS).status_code == 204
    assert len(base64.urlsafe_b64decode(client.get("/api/push/key").json()["key"] + "=")) == 65


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://fcm.googleapis.com/x",
        "https://localhost/x",
        "https://169.254.169.254/latest",
        "https://fcm.googleapis.com.evil.com/x",
        "https://evil-push.apple.com.evil.com/x",
        "https://evilpush.apple.com/x",
        "https://fcm.googleapis.com:8443/x",
        "https://me@fcm.googleapis.com/x",
        "https://[bad/x",
    ],
)
def test_the_server_never_calls_other_addresses(client, endpoint):
    sign_in(client)
    body = Browser().subscription | {"endpoint": endpoint}
    assert client.post("/api/push/devices", json=body, headers=HEADERS).status_code == 422


@pytest.mark.parametrize("host", ["web.push.apple.com", "updates.push.services.mozilla.com"])
def test_other_browsers_are_supported(client, host):
    sign_in(client)
    body = Browser().subscription | {"endpoint": f"https://{host}/x"}
    assert client.post("/api/push/devices", json=body, headers=HEADERS).status_code == 204


def test_a_phone_can_read_its_notification_and_nobody_else(client, posted, tmp_path):
    sign_in(client)
    phone = Browser()
    client.post("/api/push/devices", json=phone.subscription, headers=HEADERS)
    assert client.post("/api/push/test", headers=HEADERS).status_code == 204
    url, data, headers = posted.items[0]
    assert url == phone.subscription["endpoint"]
    assert phone.read(data)["body"] == "Notifications are on"
    assert b"Notifications" not in data
    assert {k.lower(): v for k, v in headers.items()}["urgency"] == "high"
    assert b"fcm/send/phone" not in (tmp_path / "test.db").read_bytes()  # stored encrypted

    client.request("DELETE", "/api/push/devices", json=phone.subscription, headers=HEADERS)
    assert client.post("/api/push/test", headers=HEADERS).status_code == 502


def test_a_device_that_turned_them_off_is_forgotten(client, posted):
    sign_in(client)
    client.post("/api/push/devices", json=Browser().subscription, headers=HEADERS)
    posted.status = 410
    client.post("/api/push/test", headers=HEADERS)
    client.post("/api/push/test", headers=HEADERS)
    assert len(posted.items) == 1


def test_signing_out_forgets_this_device_only(client, posted):
    sign_in(client)
    phone, laptop = Browser(), Browser()
    laptop.subscription["endpoint"] += "-laptop"
    for browser in (phone, laptop):
        client.post("/api/push/devices", json=browser.subscription, headers=HEADERS)
    leaving = {"device": phone.subscription["endpoint"]}
    left = client.post("/api/auth/logout", json=leaving, headers=HEADERS)
    assert left.status_code == 204
    assert "clear-site-data" not in left.headers  # It would hold up the answer.
    assert client.get("/api/auth/me").status_code == 401
    # Without a session it does nothing.
    leaving = {"device": laptop.subscription["endpoint"]}
    assert client.post("/api/auth/logout", json=leaving, headers=HEADERS).status_code == 204

    cleared = client.post("/api/auth/clear-cache", headers=HEADERS)
    assert cleared.headers["clear-site-data"] == '"cache"'

    sign_in(client)
    assert client.post("/api/push/test", headers=HEADERS).status_code == 204
    assert [url for url, *_ in posted.items] == [laptop.subscription["endpoint"]]


# Noticing new messages


def message(id, text, outgoing=False):
    return Message(id=id, outgoing=outgoing, text=text, sent_at=datetime.now(UTC))


class Gateway:
    made = []
    waiting = []  # what is in the chat before connecting
    uploads = 0

    def __init__(self, credentials, bot):
        self.newest = self.seen_up_to = 0
        self.open, self.failure = True, None
        self.messages = list(self.waiting)
        self.made.append(self)

    async def stay_connected(self):
        if self.failure:
            raise self.failure

    async def close(self):
        self.open = False

    async def history(self, limit):
        return self.messages[-limit:], False

    async def send(self, text):
        self.messages.append(message(self.messages[-1].id + 1, text, outgoing=True))

    def write(self, id, text):
        """You send this, here or in Telegram."""
        self.messages.append(message(id, text, outgoing=True))
        if is_start(text):
            self.on_start()

    def receive(self, id, text):
        self.newest = id
        self.messages.append(message(id, text))
        self.on_news(News("message", text, lambda: self.seen_up_to < id == self.newest))


@pytest.fixture
def servers(tmp_path, monkeypatch):
    """Two servers on one database, as during a deploy."""
    monkeypatch.setattr(module, "TelegramGateway", Gateway)
    monkeypatch.setattr(module, "READ_SECONDS", 0.05)
    monkeypatch.setattr(Gateway, "made", [])
    settings = make_settings(f"sqlite+aiosqlite:///{tmp_path}/push.db")

    def run(scenario):
        async def whole():
            store = AccountStore(settings)
            await store.open()
            await store.save("me", Credentials(api_id=1, api_hash="h", session="s"))
            await store.set_bot("me", "instinct_telegram_bot", "Instinct")
            pusher = Pusher(store, settings)
            stories = NewsStore(store.sessions, pusher)
            first, second = (Connections(store, pusher, stories) for _ in range(2))
            try:
                await scenario(store, first, second)
            finally:
                await first.close()
                await second.close()
                await store.close()

        asyncio.run(whole())

    return run


def test_unread_messages_are_sent_even_when_nobody_has_the_page_open(servers, posted):
    phone = Browser()

    async def scenario(store, server, _):
        await server.watch()
        assert not Gateway.made  # nobody asked for notifications
        await store.add_device("me", phone.subscription)
        await server.watch()
        await server.tidy()
        gateway = Gateway.made[0]
        assert gateway.open

        gateway.receive(1, "Read on the laptop")
        gateway.seen_up_to = 1
        await asyncio.sleep(0.1)
        assert not posted.items

        gateway.receive(2, "First")
        gateway.receive(3, "Second")
        await asyncio.sleep(0.3)
        assert [phone.read(data) for _, data, _ in posted.items] == [
            {
                "title": "Instinct",
                "body": "Second",
                "tag": "instinct_telegram_bot-message",
                "url": "/#chat",
            }
        ]

        await store.remove_device("me", phone.subscription["endpoint"])
        await server.watch()
        await server.tidy()
        assert not gateway.open

    servers(scenario)


def test_news_in_the_chat_goes_to_the_news_page(servers, posted, monkeypatch):
    phone = Browser()
    old = message(1, "#news Read long ago\nIt was in the chat already")
    monkeypatch.setattr(Gateway, "waiting", [old])

    async def scenario(store, first, second):
        stories = first._stories
        titles = lambda all: sorted(s.title for s in all)  # noqa: E731
        await store.add_device("me", phone.subscription)
        await first.watch()
        await asyncio.sleep(0.1)
        assert await stories.all("me") == []

        gateway = Gateway.made[0]
        gateway.seen_up_to = 2  # Also notified if the chat is open.
        gateway.receive(2, "#news\nTitle: Rates cut\nWhat happened: By 0.25%\nImportance: High")
        await asyncio.sleep(0.3)
        (story,) = await stories.all("me")
        assert [phone.read(data) for _, data, _ in posted.items] == [
            {
                "title": "Important: Rates cut",
                "body": "By 0.25%",
                "tag": f"news-{story.id}",
                "url": f"/#news/{story.id}",
                "news": story.id,
            }
        ]

        # While no server was running.
        await first.drop("me")
        mine = message(4, "#news Mine\nNot from the bot", outgoing=True)
        monkeypatch.setattr(
            Gateway, "waiting", [*gateway.messages, message(3, "#news Missed\nWhile off"), mine]
        )
        await second.watch()
        await asyncio.sleep(0.3)
        assert titles(await stories.all("me")) == ["Missed", "Rates cut"]
        assert len(posted.items) == 2

    servers(scenario)


def test_the_bot_is_asked_for_news_once_after_start(servers, monkeypatch):
    monkeypatch.setattr(news_module, "START_SECONDS", 0)
    asked = lambda: [  # noqa: E731
        m for gateway in Gateway.made for m in gateway.messages if m.text == INSTRUCTIONS
    ]

    async def scenario(store, server, _):
        gateway = await server.gateway("me")
        gateway.write(1, "Hello")
        gateway.receive(2, "You need an invite")
        await asyncio.sleep(0.1)
        assert not asked()  # Connecting and writing aren't enough.
        gateway.write(3, "/start invite-code")
        await asyncio.sleep(0.1)
        assert len(asked()) == 1
        gateway.write(9, "/start")
        await asyncio.sleep(0.1)
        assert len(asked()) == 1

    servers(scenario)


@pytest.mark.parametrize(("minutes", "times"), [(2, 1), (60 * 24, 0)])
def test_start_just_before_connecting_counts(servers, monkeypatch, minutes, times):
    monkeypatch.setattr(news_module, "START_SECONDS", 0)
    start = message(1, "/start", outgoing=True)
    start.sent_at -= timedelta(minutes=minutes)
    monkeypatch.setattr(Gateway, "waiting", [start])

    async def scenario(store, server, _):
        gateway = await server.gateway("me")
        await asyncio.sleep(0.1)
        assert sum(m.text == INSTRUCTIONS for m in gateway.messages) == times

    servers(scenario)


def test_start_while_hisaab_was_closed_counts(servers, monkeypatch):
    monkeypatch.setattr(news_module, "START_SECONDS", 0)
    monkeypatch.setattr(Gateway, "waiting", [message(1, "Hello", outgoing=True)])

    async def scenario(store, server, _):
        await server.gateway("me")
        await asyncio.sleep(0.1)
        await server.drop("me")
        monkeypatch.setattr(
            Gateway, "waiting", [*Gateway.waiting, message(2, "/start", outgoing=True)]
        )
        gateway = await server.gateway("me")
        await asyncio.sleep(0.1)
        assert [m.text for m in gateway.messages] == ["Hello", "/start", INSTRUCTIONS]

    servers(scenario)


def test_the_gateway_notices_start_from_telegram():
    gateway = TelegramGateway(None, "instinct_telegram_bot")
    gateway._peer = types.InputPeerUser(7, 0)
    heard = []
    gateway.on_start = lambda: heard.append(1)

    async def write(text, out=True):
        written = types.Message(1, types.PeerUser(7), datetime.now(UTC), text, out=out)
        await gateway._on_update(types.UpdateNewMessage(written, 0, 0))

    async def run():
        for text in ("/started", "hi /start", "/start", "/start abc"):
            await write(text)
        await write("/start", out=False)

    asyncio.run(run())
    assert len(heard) == 2


def test_a_lost_session_is_announced_once(servers, posted):
    phone = Browser()

    async def scenario(store, server, _):
        await store.add_device("me", phone.subscription)
        await server.watch()
        Gateway.made[0].failure = errors.AuthKeyUnregisteredError(None)
        await server.watch()
        await server.watch()
        assert len(posted.items) == 1
        assert "signed Hisaab out" in phone.read(posted.items[0][1])["body"]
        assert await store.get("me") is None
        assert await store.devices("me")  # task reminders still arrive

    servers(scenario)


def test_two_servers_never_use_one_session_at_once(servers, monkeypatch):
    async def scenario(store, first, second):
        await store.add_device("me", Browser().subscription)
        await first.watch()
        await second.watch()
        assert len(Gateway.made) == 1  # the second server waits its turn

        # Opening the page on the second server moves the session there.
        opening = asyncio.create_task(second.gateway("me"))
        await asyncio.sleep(0.1)
        assert len(Gateway.made) == 1 and Gateway.made[0].open
        await first.keep_holds()
        assert not Gateway.made[0].open
        await opening
        await first.watch()
        assert [g.open for g in Gateway.made] == [False, True]

        # When it stops, the first server carries on watching.
        await second.close()
        await first.watch()
        assert [g.open for g in Gateway.made] == [False, False, True]

    servers(scenario)


def test_an_upload_finishes_before_the_session_moves(servers, monkeypatch):
    async def scenario(store, first, second):
        gateway = await first.gateway("me")
        gateway.uploads = 1
        opening = asyncio.create_task(second.gateway("me"))
        await asyncio.sleep(0.1)
        await first.keep_holds()
        assert gateway.open and len(Gateway.made) == 1
        gateway.uploads = 0
        await first.keep_holds()
        assert not gateway.open
        await opening

        # A session that was already lost is dropped even then.
        Gateway.made[1].uploads = 1
        await store.let_go("me", second._server)
        await second.keep_holds()
        assert not Gateway.made[1].open

    servers(scenario)


def test_a_closed_connection_is_a_clear_error():
    async def scenario():
        future = asyncio.get_running_loop().create_future()
        future.cancel()
        with pytest.raises(HTTPException) as failure:
            await telegram(future)
        assert failure.value.status_code == 503

        waiting = asyncio.create_task(telegram(asyncio.sleep(9)))
        await asyncio.sleep(0)
        waiting.cancel()
        with pytest.raises(asyncio.CancelledError):
            await waiting

    asyncio.run(scenario())


def test_a_crashed_server_does_not_keep_the_session(servers, monkeypatch):
    async def scenario(store, first, second):
        assert await store.take_hold("me", "crashed", ask=False)
        assert not await store.take_hold("me", "new", ask=False)
        monkeypatch.setattr("app.accounts.HOLD_SECONDS", -1)
        assert await store.take_hold("me", "new", ask=False)

    servers(scenario)


def test_telegram_updates_become_notifications():
    gateway = TelegramGateway(None, "instinct_telegram_bot")
    gateway._peer = types.InputPeerUser(7, 0)
    heard = []
    gateway.on_news = lambda news: heard.append(news.text)

    def message(id, text="", out=False, user=7, media=None):
        return types.UpdateNewMessage(
            types.Message(
                id=id,
                peer_id=types.PeerUser(user),
                date=datetime.now(UTC),
                message=text,
                out=out,
                media=media,
            ),
            0,
            0,
        )

    contact = types.MessageMediaContact("1", "Asha", "", "", 1)

    async def run():
        await gateway._on_update(message(1, "Hello"))
        await gateway._on_update(message(2, "Mine", out=True))
        await gateway._on_update(message(3, "Another chat", user=8))
        await gateway._on_update(message(4, media=contact))
        await gateway._on_update(
            types.UpdateShortMessage(5, 7, "Short", 0, 0, datetime.now(UTC), out=False)
        )
        await gateway._on_update(types.UpdateReadHistoryInbox(types.PeerUser(7), 5, 0, 0, 0))

    asyncio.run(run())
    assert heard == ["Hello", "Contact: Asha 1", "Short"]
    assert (gateway.newest, gateway.seen_up_to) == (5, 5)


def test_unread_count_and_reading_elsewhere_reaches_open_pages():
    gateway = TelegramGateway(None, "instinct_telegram_bot")
    gateway._peer = types.InputPeerUser(7, 0)

    class Client:
        async def __call__(self, request):
            return SimpleNamespace(dialogs=[SimpleNamespace(unread_count=3)])

    async def connected():
        return Client()

    gateway._connected = connected
    before = gateway._cursor, gateway._version

    async def run():
        assert await gateway.unread() == 3
        read = types.UpdateReadHistoryInbox(types.PeerUser(7), 5, 0, 0, 0)
        await gateway._on_update(read)
        await gateway._on_update(read)  # Nothing new the second time.

    asyncio.run(run())
    assert (gateway._cursor, gateway._version) == (before[0] + 1, before[1])


def test_only_the_bots_new_reactions_become_notifications():
    gateway = TelegramGateway(None, "instinct_telegram_bot")
    gateway._peer = types.InputPeerUser(7, 0)
    heard = []
    gateway.on_news = heard.append
    now = datetime.now(UTC)

    async def raw(message_id):
        if message_id == 99:
            raise LookupError
        text = "[Hisaab: Setup]\nAdd news" if message_id == 98 else "Lunch 240"
        return types.Message(message_id, types.PeerUser(7), now, text)

    gateway._raw = raw

    def reactions(*given, listed=True):
        """Each is who reacted, the emoji and how long ago."""
        return types.MessageReactions(
            results=[
                types.ReactionCount(types.ReactionEmoji(e), 1, 0 if who == "me" else None)
                for who, e, _ in given
            ],
            recent_reactions=[
                types.MessagePeerReaction(
                    types.PeerUser(7 if who == "bot" else 1),
                    now - timedelta(seconds=age),
                    types.ReactionEmoji(e),
                )
                for who, e, age in given
            ]
            if listed
            else None,
        )

    async def change(message_id, value, user=7):
        await gateway._on_update(
            types.UpdateMessageReactions(types.PeerUser(user), message_id, value)
        )

    async def run():
        fire = ("bot", "🔥", 1)
        await change(1, reactions(("me", "👍", 1)))
        await change(1, reactions(("me", "👍", 1), fire))
        await change(1, reactions(fire))  # yours was removed, the bot's is repeated
        await change(2, reactions(("bot", "👏", 9999), ("me", "👍", 1)))  # an old one
        await change(3, reactions(fire), user=8)  # another chat
        await change(98, reactions(fire))  # to what Hisaab sent by itself
        await change(99, reactions(fire))
        await change(4, reactions(("me", "👍", 1), ("bot", "❤", 1), listed=False))
        told = "[Hisaab: Expense]\nGo to Hisaab.\n\nMy message: Bus 40"
        edited = types.Message(5, types.PeerUser(7), now, told, out=True)
        edited.reactions = reactions(fire)
        await gateway._on_update(types.UpdateEditMessage(edited, 0, 0))
        assert heard[-1].unseen()
        gateway._saw(0)
        assert not heard[-1].unseen()

    asyncio.run(run())
    assert [news.text for news in heard] == [
        "Reacted 🔥 to: Lunch 240",
        "Reacted 🔥",
        "Reacted ❤ to: Lunch 240",
        "Reacted 🔥 to: Bus 40",
    ]
    assert {news.kind for news in heard} == {"reaction"}
