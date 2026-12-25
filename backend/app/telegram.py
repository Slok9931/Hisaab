"""Talks to one person's bot through their own Telegram account (MTProto)."""

import asyncio
import math
import mimetypes
import time
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import BinaryIO, Literal

from pydantic import BaseModel
from telethon import TelegramClient, events, functions, types
from telethon.errors import MessageNotModifiedError
from telethon.sessions import StringSession

from app.accounts import Credentials
from app.convert import audio_seconds, to_voice_note, video_details
from app.failures import TelegramDisconnected
from app.messages import (
    SETUP,
    Media,
    Message,
    has_topic,
    is_start,
    summary,
    to_button,
    to_message,
)

CHUNK = 512 * 1024
UPLOAD_PART_KB = 512  # The most Telegram allows. Fewer round trips make uploads much faster.
MAX_PHOTO_BYTES = 10 * 1024 * 1024
TYPING_SECONDS = 6
DRAFT_SECONDS = 30
CHECK_SECONDS = 5 * 60
FRESH_SECONDS = 2 * 60  # An older reaction is only being repeated, for example after an edit.

SendMode = Literal["auto", "file", "voice"]


class Command(BaseModel):
    command: str
    description: str


class BotInfo(BaseModel):
    commands: list[Command]
    reactions: list[str]


class Updates(BaseModel):
    cursor: int  # moves on any change
    version: int  # moves when messages changed
    typing: bool
    draft: str | None
    read_up_to: int


def make_client(credentials: Credentials) -> TelegramClient:
    return TelegramClient(
        StringSession(credentials.session),
        credentials.api_id,
        credentials.api_hash,
        device_model="Hisaab",  # the name shown in Telegram > Settings > Devices
    )


@dataclass
class News:
    """Something from the bot that is worth a notification."""

    kind: Literal["message", "reaction"]
    text: str
    unseen: Callable[[], bool]


_MESSAGE_UPDATES = (
    types.UpdateNewMessage,
    types.UpdateEditMessage,
    types.UpdateShortMessage,
    types.UpdateMessageReactions,
)


class TelegramGateway:
    def __init__(self, credentials: Credentials, bot: str) -> None:
        self._credentials = credentials
        self._bot = bot
        self._client: TelegramClient | None = None
        self._closed = False
        self.uploads = 0  # under way, during which the session must stay here
        self._peer: types.InputPeerUser | None = None
        self._info: BotInfo | None = None
        self._lock = asyncio.Lock()

        # Starting from the clock means a restart always looks like a change to open pages.
        self._cursor = self._version = int(time.time() * 1000)
        self._changed = asyncio.Event()
        self._typing_until = 0.0
        self._draft: str | None = None
        self._read_up_to = 0

        # For notifications
        self.on_news: Callable[[News], None] | None = None
        self.on_start: Callable[[], None] | None = None  # when you send /start
        self.newest = 0  # the bot's newest message since connecting
        self.seen_up_to = 0  # the newest one you have read, here or in Telegram
        self.looked_at = -math.inf  # when you last looked at the chat
        self._reactions: dict[int, set] = {}  # the bot's, by message
        self._checked = -math.inf

    async def _connected(self) -> TelegramClient:
        async with self._lock:
            if self._closed:
                raise ConnectionError("This connection was closed")
            if self._client is None:
                self._client = make_client(self._credentials)
                self._client.add_event_handler(self._on_update, events.Raw())
            if not self._client.is_connected():
                await self._client.connect()
            if not await self._client.is_user_authorized():
                raise TelegramDisconnected
            if self._peer is None:
                self._peer = await self._client.get_input_entity(self._bot)
            return self._client

    async def stay_connected(self) -> None:
        """Reconnects if needed, and now and then checks that the session still works."""
        client = await self._connected()
        if time.monotonic() - self._checked > CHECK_SECONDS:
            await client(functions.updates.GetStateRequest())
            self._checked = time.monotonic()

    # Live changes

    def _notify(self, messages: bool = True) -> None:
        self._cursor += 1
        if messages:
            self._version = self._cursor
        self._changed.set()
        self._changed = asyncio.Event()

    async def _on_update(self, update) -> None:
        if isinstance(update, types.UpdateDeleteMessages):
            return self._notify()  # Telegram does not say which private chat it was.

        peer = getattr(update, "peer", None) or getattr(
            getattr(update, "message", None), "peer_id", None
        )
        user_id = getattr(peer, "user_id", None) or getattr(update, "user_id", None)
        if self._peer is None or user_id != self._peer.user_id:
            return

        if isinstance(update, _MESSAGE_UPDATES):
            if isinstance(update, types.UpdateNewMessage | types.UpdateShortMessage):
                self._typing_until, self._draft = 0.0, None
                self._announce_message(update)
            self._notify()
            await self._announce_reactions(update)
        elif isinstance(update, types.UpdateReadHistoryInbox):
            self._saw(update.max_id)
        elif isinstance(update, types.UpdateReadHistoryOutbox):
            self._read_up_to = max(self._read_up_to, update.max_id)
            self._notify(messages=False)
        elif isinstance(update, types.UpdateUserTyping):
            now = time.monotonic()
            if isinstance(update.action, types.SendMessageCancelAction):
                self._typing_until, self._draft = 0.0, None
            elif isinstance(update.action, types.SendMessageTextDraftAction):
                self._draft = update.action.text.text
                self._typing_until = now + DRAFT_SECONDS
            else:
                self._typing_until = now + TYPING_SECONDS
            self._notify(messages=False)

    def _saw(self, up_to: int) -> None:
        self.looked_at = time.monotonic()
        if up_to > self.seen_up_to:
            self.seen_up_to = up_to
            self._notify(messages=False)  # Another page may be showing that there is something new.

    def _announce_message(self, update) -> None:
        if isinstance(update, types.UpdateShortMessage):
            raw, text = update, update.message or "New message"
        elif isinstance(update.message, types.Message):
            raw, text = update.message, summary(update.message)
        else:
            return  # a service message, such as 'pinned a message'
        if raw.out:
            self._began(text)
            return
        self.newest = max(self.newest, raw.id)
        if self.on_news:
            # Of several in a row, only the last is worth a notification.
            unseen = lambda: self.seen_up_to < raw.id == self.newest  # noqa: E731
            self.on_news(News("message", text, unseen))

    def _began(self, text: str) -> None:
        if self.on_start and is_start(text):
            self.on_start()

    def _new_reactions(self, message_id: int, reactions: types.MessageReactions) -> list[str]:
        """Emoji the bot has just added. Telegram repeats all reactions on every change."""
        if reactions.recent_reactions:
            now = datetime.now(UTC)
            found = {
                (getattr(r.reaction, "emoticon", ""), r.date): r.date is None
                or abs((now - r.date).total_seconds()) < FRESH_SECONDS
                for r in reactions.recent_reactions
                if getattr(r.peer_id, "user_id", None) == self._peer.user_id
            }
        elif reactions.min:
            return []  # This short form doesn't say which ones are yours.
        else:
            found = {
                (getattr(r.reaction, "emoticon", ""), None): True
                for r in reactions.results
                if r.count > (r.chosen_order is not None)
            }
        before = self._reactions.get(message_id, set())
        self._reactions[message_id] = set(found)
        return [key[0] for key, fresh in found.items() if fresh and key not in before]

    async def _announce_reactions(self, update) -> None:
        if isinstance(update, types.UpdateMessageReactions):
            message, message_id, reactions = None, update.msg_id, update.reactions
        elif isinstance(update, types.UpdateEditMessage):
            message = update.message
            message_id, reactions = message.id, getattr(message, "reactions", None)
        else:
            return
        if not reactions:
            self._reactions.pop(message_id, None)
            return
        new = self._new_reactions(message_id, reactions)
        if not new or not self.on_news:
            return
        at, newest = time.monotonic(), self.newest
        text = f"Reacted {' '.join(filter(None, new))}".strip()
        try:
            message = message or await self._raw(message_id)
            if (message.message or "").startswith(SETUP):
                return  # The chat doesn't show that message.
            text += f" to: {summary(message)}"
        except Exception:
            pass  # Still worth telling, without the message.
        # A message that follows right away is notified instead.
        unseen = lambda: self.looked_at < at and self.newest == newest  # noqa: E731
        self.on_news(News("reaction", text, unseen))

    async def updates(self, since: int | None, timeout: float) -> Updates:
        """Returns as soon as something differs from `since`, or after `timeout`."""
        await self._connected()
        if since == self._cursor:
            typing_left = self._typing_until - time.monotonic()
            if typing_left > 0:
                timeout = min(timeout, typing_left)
            try:
                await asyncio.wait_for(self._changed.wait(), timeout)
            except TimeoutError:
                pass
        typing = time.monotonic() < self._typing_until
        if not typing:
            self._draft = None
        return Updates(
            cursor=self._cursor,
            version=self._version,
            typing=typing,
            draft=self._draft,
            read_up_to=self._read_up_to,
        )

    # Reading

    async def info(self) -> BotInfo:
        client = await self._connected()
        if self._info is None:
            full = await client(functions.users.GetFullUserRequest(self._peer))
            bot = full.full_user.bot_info
            allowed = await client(functions.messages.GetAvailableReactionsRequest(0))
            self._info = BotInfo(
                commands=[
                    Command(command=c.command, description=c.description)
                    for c in (bot and bot.commands) or []
                ],
                reactions=[
                    r.reaction for r in allowed.reactions if not r.premium and not r.inactive
                ],
            )
        return self._info

    async def avatar(self) -> bytes:
        """The bot's profile photo."""
        client = await self._connected()
        data = await client.download_profile_photo(self._peer, file=bytes)
        if not data:
            raise LookupError("The bot has no profile photo")
        return data

    async def history(self, limit: int, before: int | None = None) -> tuple[list[Message], bool]:
        """Messages oldest first, and whether older ones may exist.

        Service messages (such as 'pinned a message') are skipped.
        """
        client = await self._connected()
        raw = await client.get_messages(self._peer, limit=limit, offset_id=before or 0)
        messages = [to_message(m) for m in reversed(raw) if not isinstance(m, types.MessageService)]
        if before is None:
            await self._check_read(messages)
        return messages, len(raw) >= limit

    async def _check_read(self, messages: list[Message]) -> None:
        """Updates the read ticks. Telegram doesn't reliably announce when a bot reads."""
        mine = [m.id for m in messages if m.outgoing]
        if not mine or mine[-1] <= self._read_up_to:
            return
        # A bot that has written since has seen what came before.
        answered = max((m.id for m in messages if not m.outgoing), default=0)
        read = max(self._read_up_to, answered)
        if mine[-1] > read:
            result = await self._client(
                functions.messages.GetPeerDialogsRequest([types.InputDialogPeer(self._peer)])
            )
            read = max([read, *(d.read_outbox_max_id for d in result.dialogs)])
        if read > self._read_up_to:
            self._read_up_to = read
            self._notify(messages=False)

    async def unread(self) -> int:
        """How many of the bot's messages you haven't read, here or in Telegram."""
        client = await self._connected()
        result = await client(
            functions.messages.GetPeerDialogsRequest([types.InputDialogPeer(self._peer)])
        )
        return sum(d.unread_count for d in result.dialogs)

    async def search(self, query: str) -> list[Message]:
        """Newest first."""
        client = await self._connected()
        raw = await client.get_messages(self._peer, limit=50, search=query)
        return [to_message(m) for m in raw if not isinstance(m, types.MessageService)]

    async def _raw(self, message_id: int):
        client = await self._connected()
        # Telethon returns None for ids that belong to any other chat.
        raw = await client.get_messages(self._peer, ids=message_id)
        if raw is None or isinstance(raw, types.MessageService):
            raise LookupError("That message no longer exists")
        return raw

    async def media(self, message_id: int) -> tuple[Media, object]:
        """The media's description, and a handle for `stream` or `picture`."""
        raw = await self._raw(message_id)
        media = to_message(raw).media
        if media is None:
            raise LookupError("That message has no file")
        return media, raw

    async def picture(self, raw, thumb: bool) -> bytes:
        """A whole photo, or the small preview of a video, sticker or file."""
        client = await self._connected()
        data = await client.download_media(raw, file=bytes, thumb=-1 if thumb else None)
        if not data:
            raise LookupError("No picture is available")
        return data

    async def preview_picture(self, message_id: int) -> bytes:
        raw = await self._raw(message_id)
        if not raw.web_preview or not isinstance(raw.web_preview.photo, types.Photo):
            raise LookupError("No picture is available")
        client = await self._connected()
        data = await client.download_media(raw.web_preview.photo, file=bytes)
        if not data:
            raise LookupError("No picture is available")
        return data

    async def stream(self, raw, start: int, length: int) -> AsyncIterator[bytes]:
        """Part of a document, without holding the whole file in memory."""
        client = await self._connected()
        offset = start - start % CHUNK
        skip, left = start - offset, length
        async for chunk in client.iter_download(
            raw.media.document, offset=offset, request_size=CHUNK
        ):
            part = bytes(chunk[skip : skip + left])
            skip, left = 0, left - len(part)
            yield part
            if left <= 0:
                break

    # Writing

    async def send(self, text: str, reply_to: int | None = None) -> Message:
        client = await self._connected()
        # parse_mode=None sends exactly what was typed, without Markdown rewriting.
        sent = await client.send_message(
            self._peer,
            text,
            parse_mode=None,
            reply_to=reply_to,
            # The link to Hisaab isn't worth a picture.
            link_preview=not (has_topic(text) or text.startswith(SETUP)),
        )
        self._began(text)  # Telegram doesn't always report what was sent from here.
        return to_message(sent)

    async def send_file(
        self,
        file: BinaryIO,
        size: int,
        name: str,
        mode: SendMode = "auto",
        caption: str = "",
        reply_to: int | None = None,
    ) -> Message:
        self.uploads += 1
        try:
            return await self._send_file(file, size, name, mode, caption, reply_to)
        finally:
            self.uploads -= 1

    async def _send_file(
        self,
        file: BinaryIO,
        size: int,
        name: str,
        mode: SendMode,
        caption: str,
        reply_to: int | None,
    ) -> Message:
        client = await self._connected()
        mime = mimetypes.guess_type(name)[0] or "application/octet-stream"
        attributes = None
        if mode == "voice":
            file, seconds = await asyncio.to_thread(to_voice_note, file)
            name, mime, size = "voice.ogg", "audio/ogg", file.getbuffer().nbytes
            attributes = [types.DocumentAttributeAudio(duration=seconds, voice=True)]
        elif mode == "auto" and mime.startswith("video/"):
            if details := await asyncio.to_thread(video_details, file):
                seconds, width, height = details
                attributes = [
                    types.DocumentAttributeVideo(
                        duration=seconds, w=width, h=height, supports_streaming=True
                    )
                ]
        elif mode == "auto" and mime.startswith("audio/"):
            seconds = await asyncio.to_thread(audio_seconds, file)
            if seconds is not None:
                attributes = [types.DocumentAttributeAudio(duration=seconds)]
        uploaded = await client.upload_file(
            file, file_size=size, file_name=name, part_size_kb=UPLOAD_PART_KB
        )
        too_big = mime.startswith("image/") and size > MAX_PHOTO_BYTES
        return to_message(
            await client.send_file(
                self._peer,
                uploaded,
                caption=caption,
                parse_mode=None,
                reply_to=reply_to,
                mime_type=mime,
                attributes=attributes,
                voice_note=mode == "voice",
                force_document=mode == "file" or too_big,
            )
        )

    async def edit(self, message_id: int, text: str) -> Message:
        raw = await self._raw(message_id)
        if not raw.out:
            raise LookupError("You can only edit your own messages")
        client = await self._connected()
        try:
            edited = await client.edit_message(
                self._peer, message_id, text, parse_mode=None, link_preview=not has_topic(text)
            )
        except MessageNotModifiedError:
            return to_message(raw)
        self._notify()
        return to_message(edited)

    async def delete(self, message_id: int) -> None:
        """Deletes for both sides."""
        # Telegram ignores the chat when deleting private messages, so check it is this one.
        await self._raw(message_id)
        client = await self._connected()
        await client.delete_messages(self._peer, [message_id], revoke=True)
        self._notify()

    async def react(self, message_id: int, emoji: str | None) -> Message:
        """Sets your reaction, or removes it when `emoji` is None."""
        client = await self._connected()
        reaction = [types.ReactionEmoji(emoji)] if emoji else []
        await client(
            functions.messages.SendReactionRequest(self._peer, message_id, reaction=reaction)
        )
        self._notify()
        return to_message(await self._raw(message_id))

    async def mark_read(self, up_to: int) -> None:
        client = await self._connected()
        await client.send_read_acknowledge(self._peer, max_id=up_to)
        self._saw(up_to)

    async def press(self, message_id: int, row: int, column: int) -> str | None:
        """Presses a bot button and returns the bot's pop-up notice, if it sends one."""
        raw = await self._raw(message_id)
        try:
            button = raw.buttons[row][column]
        except (TypeError, IndexError):
            raise LookupError("That button is no longer available") from None
        if to_button(button, row, column).kind != "action":
            raise LookupError("That button only works inside Telegram")
        result = await raw.click(row, column)
        notice = getattr(result, "message", None)
        return notice if isinstance(notice, str) else None

    async def close(self) -> None:
        self._closed = True
        self._notify(messages=False)
        async with self._lock:
            if self._client is not None:
                await self._client.disconnect()
