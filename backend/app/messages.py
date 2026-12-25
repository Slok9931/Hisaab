"""Turns Telegram messages into the plain shapes the web app shows."""

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel
from telethon import types


class Button(BaseModel):
    row: int
    column: int
    text: str
    kind: Literal["action", "link", "unsupported"]
    url: str | None = None


class Entity(BaseModel):
    """Formatting. Offsets count UTF-16 units, the same as JavaScript strings."""

    type: str
    offset: int
    length: int
    url: str | None = None


class Media(BaseModel):
    key: str
    kind: Literal["photo", "video", "gif", "round", "voice", "audio", "sticker", "file"]
    name: str | None = None
    mime: str
    size: int | None = None
    width: int | None = None
    height: int | None = None
    duration: float | None = None
    has_thumb: bool = False


class LinkPreview(BaseModel):
    url: str
    site: str | None = None
    title: str | None = None
    description: str | None = None
    has_image: bool = False


class Extra(BaseModel):
    """Content with no player here, such as a location or a poll."""

    label: str
    url: str | None = None


class Reaction(BaseModel):
    emoji: str
    count: int
    mine: bool


class Message(BaseModel):
    id: int
    outgoing: bool
    text: str
    sent_at: datetime
    edited: bool = False
    forwarded: bool = False
    reply_to: int | None = None
    entities: list[Entity] = []
    media: Media | None = None
    preview: LinkPreview | None = None
    extra: Extra | None = None
    reactions: list[Reaction] = []
    buttons: list[list[Button]] = []


_ENTITY_TYPES = {
    types.MessageEntityBold: "bold",
    types.MessageEntityItalic: "italic",
    types.MessageEntityUnderline: "underline",
    types.MessageEntityStrike: "strike",
    types.MessageEntitySpoiler: "spoiler",
    types.MessageEntityCode: "code",
    types.MessageEntityPre: "pre",
    types.MessageEntityBlockquote: "quote",
    types.MessageEntityTextUrl: "link",
    types.MessageEntityUrl: "link",
    types.MessageEntityEmail: "email",
    types.MessageEntityBotCommand: "command",
}


def to_button(raw, row: int, column: int) -> Button:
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


def _entities(raw) -> list[Entity]:
    found = []
    for item in raw.entities or []:
        kind = _ENTITY_TYPES.get(type(item))
        if not kind:
            continue
        url = getattr(item, "url", None)
        if url and not url.lower().startswith(("https://", "http://", "tg://", "mailto:")):
            continue
        found.append(Entity(type=kind, offset=item.offset, length=item.length, url=url))
    return found


def _media(raw) -> Media | None:
    # raw.photo and raw.document also match link previews, so check the media type itself.
    if isinstance(raw.media, types.MessageMediaPhoto) and isinstance(raw.media.photo, types.Photo):
        photo = raw.media.photo
        sizes = [s for s in photo.sizes if getattr(s, "w", None)]
        largest = max(sizes, key=lambda s: s.w * s.h, default=None)
        return Media(
            key=str(photo.id),
            kind="photo",
            name=f"photo-{raw.id}.jpg",
            mime="image/jpeg",
            width=largest and largest.w,
            height=largest and largest.h,
        )
    if not isinstance(raw.media, types.MessageMediaDocument) or not isinstance(
        raw.media.document, types.Document
    ):
        return None

    document = raw.media.document
    media = Media(
        key=str(document.id),
        kind="file",
        mime=document.mime_type or "application/octet-stream",
        size=document.size,
        has_thumb=any(
            isinstance(t, types.PhotoSize | types.PhotoSizeProgressive | types.PhotoCachedSize)
            for t in document.thumbs or []
        ),
    )
    attributes = {type(a): a for a in document.attributes}
    if named := attributes.get(types.DocumentAttributeFilename):
        media.name = named.file_name
    if size := attributes.get(types.DocumentAttributeImageSize):
        media.width, media.height = size.w, size.h
    if video := attributes.get(types.DocumentAttributeVideo):
        media.kind = "round" if video.round_message else "video"
        media.width, media.height, media.duration = video.w, video.h, video.duration
    if audio := attributes.get(types.DocumentAttributeAudio):
        media.kind = "voice" if audio.voice else "audio"
        media.duration = audio.duration
        media.name = audio.title or media.name
    if types.DocumentAttributeAnimated in attributes:
        media.kind = "gif"
    if types.DocumentAttributeSticker in attributes:
        media.kind = "sticker"
    return media


def _preview(raw) -> LinkPreview | None:
    page = raw.web_preview
    if not page or not page.url.startswith(("https://", "http://")):
        return None
    if not (page.title or page.description):
        return None
    return LinkPreview(
        url=page.url,
        site=page.site_name,
        title=page.title,
        description=page.description,
        has_image=isinstance(page.photo, types.Photo),
    )


def _extra(raw) -> Extra | None:
    media = raw.media
    geo = getattr(media, "geo", None)
    if isinstance(geo, types.GeoPoint):
        url = f"https://www.google.com/maps?q={geo.lat},{geo.long}"
        return Extra(label=getattr(media, "title", None) or "Location", url=url)
    if isinstance(media, types.MessageMediaContact):
        name = f"{media.first_name} {media.last_name}".strip()
        return Extra(label=f"Contact: {name} {media.phone_number}".strip())
    if isinstance(media, types.MessageMediaPoll):
        question = getattr(media.poll.question, "text", media.poll.question)
        return Extra(label=f"Poll: {question} (open in Telegram to vote)")
    if isinstance(media, types.MessageMediaDice):
        return Extra(label=f"{media.emoticon} {media.value}")
    known = (
        types.MessageMediaPhoto,
        types.MessageMediaDocument,
        types.MessageMediaWebPage,
        types.MessageMediaEmpty,
    )
    if media is None or isinstance(media, known):
        return None
    return Extra(label="This message can only be opened in Telegram")


def _reactions(raw) -> list[Reaction]:
    if not raw.reactions:
        return []
    return [
        Reaction(emoji=r.reaction.emoticon, count=r.count, mine=r.chosen_order is not None)
        for r in raw.reactions.results
        if isinstance(r.reaction, types.ReactionEmoji)
    ]


_KINDS = {
    "photo": "Photo",
    "video": "Video",
    "gif": "GIF",
    "round": "Video message",
    "voice": "Voice message",
    "audio": "Audio",
    "sticker": "Sticker",
}


# What the web page puts in front of a message about tasks, expenses and so on. It tells the bot
# to use Hisaab, see frontend/src/topics.ts.
_TOPIC = re.compile(r"^\[Hisaab: (\w+)\]\n.*?\n\nMy message:\s*", re.DOTALL)


# The first line of what Hisaab tells the bot by itself. The chat doesn't show that message,
# see frontend/src/topics.ts.
SETUP = "[Hisaab: Setup]"


_START = re.compile(r"/start(\s|$)")


def is_start(text: str) -> bool:
    """Whether this is how people begin with a bot. An invite link adds a code after it."""
    return _START.match(text) is not None


def has_topic(text: str) -> bool:
    return _TOPIC.match(text) is not None


def summary(raw) -> str:
    """One line for a notification."""
    text = _TOPIC.sub("", raw.message or "")
    if text and text != "(attached)":
        return text
    if media := _media(raw):
        return _KINDS.get(media.kind) or media.name or "File"
    extra = _extra(raw)
    return extra.label if extra else "New message"


def to_message(raw) -> Message:
    return Message(
        id=raw.id,
        outgoing=bool(raw.out),
        text=raw.raw_text or "",
        sent_at=raw.date,
        # Telegram also sets edit_date for reactions, and hides those with edit_hide.
        edited=raw.edit_date is not None and not raw.edit_hide,
        forwarded=raw.fwd_from is not None,
        reply_to=getattr(raw.reply_to, "reply_to_msg_id", None),
        entities=_entities(raw),
        media=_media(raw),
        preview=_preview(raw),
        extra=_extra(raw),
        reactions=_reactions(raw),
        buttons=[
            [to_button(b, r, c) for c, b in enumerate(row)]
            for r, row in enumerate(raw.buttons or [])
        ],
    )
