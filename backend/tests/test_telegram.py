import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from telethon import types
from telethon.tl.custom.message import Message as RawMessage

from app.accounts import Credentials
from app.messages import to_message
from app.telegram import CHUNK, TelegramGateway

BOT = 42


def raw_message(**kwargs):
    return RawMessage(
        id=1, peer_id=types.PeerUser(BOT), date=datetime.now(UTC), message="hi", **kwargs
    )


def reactions(*results):
    return types.MessageReactions(results=list(results))


@pytest.fixture
def gateway():
    gateway = TelegramGateway(Credentials(api_id=1, api_hash="h", session=""), "bot")
    gateway._peer = types.InputPeerUser(BOT, 0)

    async def connected():
        return gateway._client

    gateway._connected = connected
    return gateway


def test_reacting_does_not_mark_a_message_edited():
    heart = types.ReactionCount(types.ReactionEmoji("❤"), count=1, chosen_order=0)
    raw = raw_message(edit_date=datetime.now(UTC), edit_hide=True, reactions=reactions(heart))
    message = to_message(raw)
    assert not message.edited
    assert message.reactions[0].model_dump() == {"emoji": "❤", "count": 1, "mine": True}
    assert to_message(raw_message(edit_date=datetime.now(UTC))).edited


def test_formatting_and_unsafe_links():
    message = to_message(
        raw_message(
            entities=[
                types.MessageEntityBold(0, 1),
                types.MessageEntityTextUrl(0, 2, "javascript:alert(1)"),
            ]
        )
    )
    assert [e.type for e in message.entities] == ["bold"]


def test_voice_note_media():
    document = types.Document(
        id=9, access_hash=0, file_reference=b"", date=None, mime_type="audio/ogg", size=5, dc_id=1,
        attributes=[types.DocumentAttributeAudio(duration=3, voice=True)],
    )  # fmt: skip
    media = to_message(raw_message(media=types.MessageMediaDocument(document=document))).media
    assert (media.kind, media.duration, media.size) == ("voice", 3, 5)


def test_updates_wake_up_waiting_pages(gateway):
    async def run():
        start = await gateway.updates(None, 5)
        waiting = asyncio.create_task(gateway.updates(start.cursor, 5))
        await asyncio.sleep(0.01)

        # Another chat changes nothing.
        other = types.UpdateNewMessage(SimpleNamespace(peer_id=types.PeerUser(7)), 0, 0)
        await gateway._on_update(other)
        await asyncio.sleep(0.01)
        assert not waiting.done()

        await gateway._on_update(types.UpdateUserTyping(BOT, types.SendMessageTypingAction()))
        typing = await asyncio.wait_for(waiting, 1)
        assert typing.typing and typing.version == start.version

        await gateway._on_update(types.UpdateNewMessage(raw_message(), 0, 0))
        done = await gateway.updates(typing.cursor, 5)
        assert not done.typing and done.version > start.version

        idle = await gateway.updates(done.cursor, 0.01)
        assert idle.cursor == done.cursor

    asyncio.run(run())


def test_delete_ignores_messages_from_other_chats(gateway):
    deleted = []

    class Client:
        async def get_messages(self, peer, ids):
            return None

        async def delete_messages(self, *args, **kwargs):
            deleted.append(args)

    gateway._client = Client()
    with pytest.raises(LookupError):
        asyncio.run(gateway.delete(5))
    assert deleted == []


def test_stream_returns_exactly_the_requested_bytes(gateway):
    data = bytes(i % 251 for i in range(CHUNK * 2 + 100))

    class Client:
        async def iter_download(self, document, offset, request_size):
            for i in range(offset, len(data), request_size):
                yield data[i : i + request_size]

    gateway._client = Client()
    raw = SimpleNamespace(media=SimpleNamespace(document=None))

    async def read(start, length):
        return b"".join([part async for part in gateway.stream(raw, start, length)])

    for start, length in [(0, len(data)), (10, 5), (CHUNK - 3, 10), (CHUNK * 2 + 50, 50)]:
        assert asyncio.run(read(start, length)) == data[start : start + length]


def test_read_ticks_appear_without_an_announcement(gateway):
    class Client:
        messages, read = [], 0

        async def get_messages(self, peer, limit, offset_id):
            return self.messages

        async def __call__(self, request):
            return SimpleNamespace(dialogs=[SimpleNamespace(read_outbox_max_id=self.read)])

    def message(id, out):
        raw = raw_message(out=out)
        raw.id = id
        return raw

    async def run():
        client = gateway._client = Client()
        client.messages = [message(5, True)]
        await gateway.history(50)
        before = await gateway.updates(None, 1)
        assert before.read_up_to == 0

        # Read, with no reply yet. An open page is told without reloading messages.
        client.read = 5
        waiting = asyncio.create_task(gateway.updates(before.cursor, 5))
        await asyncio.sleep(0.01)
        await gateway.history(50)
        after = await asyncio.wait_for(waiting, 1)
        assert after.read_up_to == 5 and after.version == before.version

        # A reply means everything before it was read, whatever Telegram reports.
        client.messages = [message(8, False), message(7, True)]
        await gateway.history(50)
        assert (await gateway.updates(None, 1)).read_up_to >= 7

    asyncio.run(run())
