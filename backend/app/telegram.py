"""Talks to the bot through the owner's own Telegram account (MTProto)."""

import asyncio
from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from telethon import TelegramClient, types
from telethon.sessions import StringSession

from app.config import Settings


class Button(BaseModel):
    row: int
    column: int
    text: str
    kind: Literal["action", "link", "unsupported"]
    url: str | None = None


class Message(BaseModel):
    id: int
    outgoing: bool
    text: str
    sent_at: datetime
    edited: bool = False
    attachment: str | None = None
    buttons: list[list[Button]] = []


class TelegramUnavailable(Exception):
    pass


def _button(raw, row: int, column: int) -> Button:
    inner = raw.button
    base = {"row": row, "column": column, "text": raw.text}
    if isinstance(inner, types.KeyboardButtonUrl) and inner.url.startswith(
        ("https://", "http://", "tg://")
    ):
        return Button(**base, kind="link", url=inner.url)
    if isinstance(inner, types.KeyboardButtonCallback | types.KeyboardButton):
        return Button(**base, kind="action")
    # Contact, location, payment and web-app buttons stay inside Telegram.
    return Button(**base, kind="unsupported")


def _attachment(raw) -> str | None:
    for attr, label in (
        ("photo", "Photo"),
        ("voice", "Voice message"),
        ("video", "Video"),
        ("audio", "Audio"),
        ("sticker", "Sticker"),
        ("document", "File"),
    ):
        if getattr(raw, attr, None):
            return label
    return None


def to_message(raw) -> Message:
    return Message(
        id=raw.id,
        outgoing=bool(raw.out),
        text=raw.raw_text or "",
        sent_at=raw.date,
        edited=raw.edit_date is not None,
        attachment=_attachment(raw),
        buttons=[
            [_button(b, r, c) for c, b in enumerate(row)] for r, row in enumerate(raw.buttons or [])
        ],
    )


class TelegramGateway:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._bot = settings.telegram_bot_username.lstrip("@")
        self._client: TelegramClient | None = None
        self._lock = asyncio.Lock()

    async def _connected(self) -> TelegramClient:
        async with self._lock:
            if self._client is None:
                s = self._settings
                self._client = TelegramClient(
                    StringSession(s.telegram_session.get_secret_value()),
                    s.telegram_api_id,
                    s.telegram_api_hash.get_secret_value(),
                )
            if not self._client.is_connected():
                await self._client.connect()
            if not await self._client.is_user_authorized():
                raise TelegramUnavailable("Telegram session expired. Run the login script again.")
            return self._client

    async def history(self, limit: int, before: int | None = None) -> tuple[list[Message], bool]:
        """Messages oldest first, and whether older ones may exist.

        Service messages (such as 'pinned a message') are skipped.
        """
        client = await self._connected()
        raw = await client.get_messages(self._bot, limit=limit, offset_id=before or 0)
        messages = [to_message(m) for m in reversed(raw) if not isinstance(m, types.MessageService)]
        return messages, len(raw) >= limit

    async def send(self, text: str) -> Message:
        client = await self._connected()
        # parse_mode=None sends exactly what was typed, without Markdown rewriting.
        return to_message(await client.send_message(self._bot, text, parse_mode=None))

    async def press(self, message_id: int, row: int, column: int) -> str | None:
        """Presses a bot button and returns the bot's pop-up notice, if it sends one."""
        client = await self._connected()
        raw = await client.get_messages(self._bot, ids=message_id)
        try:
            button = raw.buttons[row][column]
        except (AttributeError, TypeError, IndexError):
            raise LookupError("That button is no longer available") from None
        if _button(button, row, column).kind != "action":
            raise LookupError("That button only works inside Telegram")
        result = await raw.click(row, column)
        notice = getattr(result, "message", None)
        return notice if isinstance(notice, str) else None

    async def close(self) -> None:
        if self._client is not None:
            await self._client.disconnect()
