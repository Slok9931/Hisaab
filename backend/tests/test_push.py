import asyncio
import base64
import json
import os
from datetime import UTC, datetime
from types import SimpleNamespace

import http_ece
import pytest
import pywebpush
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from telethon import errors, types

from app import connections as module
from app.accounts import AccountStore, Credentials
from app.connections import Connections
from app.push import Pusher
from app.telegram import TelegramGateway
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


# Noticing new messages


class Gateway:
    made = []

    def __init__(self, credentials, bot):
        self.newest = self.seen_up_to = 0
        self.open, self.failure = True, None
        self.made.append(self)

    async def stay_connected(self):
        if self.failure:
            raise self.failure

    async def close(self):
        self.open = False

    def receive(self, id, text):
        self.newest = id
        self.on_message(id, text)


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
            await store.set_bot("me", "a_bot", "Instinct")
            first, second = (Connections(store, Pusher(store, settings)) for _ in range(2))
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
            {"title": "Instinct", "body": "Second", "tag": "a_bot"}
        ]

        await store.remove_devices("me")
        await server.watch()
        await server.tidy()
        assert not gateway.open

    servers(scenario)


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


def test_a_crashed_server_does_not_keep_the_session(servers, monkeypatch):
    async def scenario(store, first, second):
        assert await store.take_hold("me", "crashed", ask=False)
        assert not await store.take_hold("me", "new", ask=False)
        monkeypatch.setattr("app.accounts.HOLD_SECONDS", -1)
        assert await store.take_hold("me", "new", ask=False)

    servers(scenario)


def test_telegram_updates_become_notifications():
    gateway = TelegramGateway(None, "a_bot")
    gateway._peer = types.InputPeerUser(7, 0)
    heard = []
    gateway.on_message = lambda *message: heard.append(message)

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
    assert heard == [(1, "Hello"), (4, "Contact: Asha 1"), (5, "Short")]
    assert (gateway.newest, gateway.seen_up_to) == (5, 5)
