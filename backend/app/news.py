"""News that each person's bot brings them: what happened, why it matters and where it's from.

The bot adds a story by writing a message in the Telegram chat that starts with #news.
"""

import asyncio
import hashlib
import logging
import re
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal, Protocol

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, ValidationError
from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Integer,
    String,
    Text,
    and_,
    func,
    or_,
    select,
    update,
)
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.jobs import Day, Link
from app.messages import SETUP, is_start
from app.push import Pusher

logger = logging.getLogger(__name__)

MAX_STORIES = 500  # The oldest make room, except those that are saved.
MAX_AN_HOUR = 60
START_SECONDS = 5  # The bot answers /start before it is asked for news.
JUST_STARTED = timedelta(minutes=10)  # A /start this recent counts when you connect.
ASK_AGAIN = timedelta(days=14)  # A bot forgets, so it is told again this often.
RETRY = timedelta(hours=1)  # After the instructions could not be sent.
LOOK_EVERY_SECONDS = 10 * 60
MAX_TITLE = 200
MAX_TEXT = 5000

# Sent to the bot after someone's /start, and again every ASK_AGAIN.
INSTRUCTIONS = f"""{SETUP}
You add news to my News page in Hisaab, https://hisaab-4s8i.onrender.com/#news. Every day, at any \
time, add the important news there without waiting for me to ask. To add a story, send it as its \
own message here in exactly this format. It then appears on the page and I get a notification.

#news
Title: <the headline>
What happened: <two or three sentences>
Why it matters: <why I should care>
Source: <who reported it>
Link: <the address of the story>
Importance: <High, Medium or Low>
Topic: <one or two words, such as AI or Placements>
Date: <the day it happened, as YYYY-MM-DD>

Only add news that is real and important, and each story only once. Leave out a line if you don't \
know it. Remember this from now on. You don't need to answer this message."""

Importance = Literal["high", "medium", "low"]
_IMPORTANCE = {
    "urgent": "high", "critical": "high", "breaking": "high", "important": "high",
    "very important": "high", "normal": "medium", "moderate": "medium", "minor": "low",
}  # fmt: skip


class StoryRow(Base):
    __tablename__ = "news_stories"

    # Made from what the story is, so that a bot that sends it twice adds it once.
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    title: Mapped[str] = mapped_column(String(MAX_TITLE))
    what: Mapped[str] = mapped_column(Text, default="")
    why: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(120), default="")
    url: Mapped[str] = mapped_column(Text, default="")
    topic: Mapped[str] = mapped_column(String(40), default="")
    importance: Mapped[str] = mapped_column(String(8), default="medium")
    day: Mapped[date | None] = mapped_column(Date)  # when it happened, if the bot said so
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    saved: Mapped[bool] = mapped_column(Boolean, default=False)


class NewsLinkRow(Base):
    """How far a person's chat has been read for news and other things that the bot adds."""

    __tablename__ = "news_links"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    # The newest chat message that was looked at, so that none is missed or read twice.
    read_up_to: Mapped[int | None] = mapped_column(Integer)
    # When the bot was last asked for news. Kept when Telegram is disconnected.
    asked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


def _importance(value: object) -> object:
    if not isinstance(value, str):
        return value
    value = value.strip().lower()
    return _IMPORTANCE.get(value, value)


def _day(value: object) -> object:
    """Bots often send a moment, such as 2026-12-24T10:00:00Z. Only its day is kept."""
    if isinstance(value, str):
        value = value.strip()
        return re.sub(r"^(\d{4}-\d\d-\d\d)[T ].*$", r"\1", value) or None
    return value


def _title(value: str) -> str:
    value = " ".join(value.split())
    if not value:
        raise ValueError("The story needs a title")
    return value


Trimmed = AfterValidator(str.strip)


class NewStory(BaseModel):
    """What a bot sends. Only the title is needed."""

    title: Annotated[str, Field(max_length=MAX_TITLE), AfterValidator(_title)]
    what_happened: Annotated[str, Field(max_length=MAX_TEXT), Trimmed] = ""
    why_it_matters: Annotated[str, Field(max_length=MAX_TEXT), Trimmed] = ""
    source: Annotated[str, Field(max_length=120), Trimmed] = ""
    url: Link = ""
    topic: Annotated[str, Field(max_length=40), Trimmed] = ""
    importance: Annotated[Importance, BeforeValidator(_importance)] = "medium"
    date: Annotated[Day | None, BeforeValidator(_day)] = None


class Story(BaseModel):
    id: str
    title: str
    what: str
    why: str
    source: str
    url: str
    topic: str
    importance: Importance
    day: date | None
    added_at: datetime
    seen_at: datetime | None
    saved: bool


class StoryChange(BaseModel):
    seen: bool | None = None
    saved: bool | None = None


def _utc(value: datetime | None) -> datetime | None:
    """SQLite forgets the time zone."""
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


def to_story(row: StoryRow) -> Story:
    values = {name: getattr(row, name) for name in Story.model_fields}
    return Story(**values | {"added_at": _utc(row.added_at), "seen_at": _utc(row.seen_at)})


# Stories in chat messages

_START = re.compile(r"^\W{0,4}#news\b[ \t]*(.*)$", re.IGNORECASE | re.MULTILINE)
_FIELDS = {
    "title": "title", "headline": "title",
    "what happened": "what_happened", "what": "what_happened", "summary": "what_happened",
    "why it matters": "why_it_matters", "why": "why_it_matters",
    "source": "source", "from": "source",
    "link": "url", "url": "url",
    "topic": "topic", "category": "topic",
    "importance": "importance", "priority": "importance",
    "date": "date",
}  # fmt: skip
_FIELD = re.compile(rf"^\W*({'|'.join(_FIELDS)})\W*?:[\s*_]*(.*)$", re.IGNORECASE)
_URL = re.compile(r"https?://[^\s<>\"]+")
_LONGEST = {"title": MAX_TITLE, "source": 120, "topic": 40}


def _read_one(text: str) -> NewStory | None:
    found: dict[str, list[str]] = {}
    field = "title"
    for line in text.splitlines():
        if match := _FIELD.match(line):
            field = _FIELDS[match[1].lower()]
            line = match[2]
        elif field == "title" and found.get("title"):
            field = "what_happened"  # Without names, the first line is the title.
        elif field not in ("title", "what_happened", "why_it_matters"):
            continue  # Only these go on. What follows the others is no longer the story.
        if line.strip():
            found.setdefault(field, []).append(line.strip())
    values = {name: "\n".join(lines) for name, lines in found.items()}
    if link := _URL.search(values.get("url", "") or values.get("source", "")):
        values["url"] = link[0].rstrip(".,;)")
        values["source"] = values.get("source", "").replace(link[0], "").strip(" \n()-–—,|")
    values = {
        name: value[: _LONGEST.get(name, MAX_TEXT)] for name, value in values.items() if value
    }
    # A bot that repeats the instructions has no story, and neither has the word on its own.
    title = values.get("title", "")
    if not title or re.match(r"[<\[{]", title) or not values.keys() - {"title", "importance"}:
        return None
    # A story with a strange date or link is still worth more than none.
    for _ in range(4):
        try:
            return NewStory(**values)
        except ValidationError as error:
            wrong = {str(problem["loc"][0]) for problem in error.errors()}
            if "title" in wrong:
                return None
            values = {name: value for name, value in values.items() if name not in wrong}
    return None


def read_stories(text: str) -> list[NewStory]:
    """The stories in a chat message. Each starts with a line that begins with #news."""
    starts = list(_START.finditer(text))
    if not starts:
        return []
    ends = [match.start() for match in starts[1:]] + [len(text)]
    stories = (
        _read_one(text[start.start(1) : end]) for start, end in zip(starts, ends, strict=True)
    )
    return [story for story in stories if story]


# Storing them


def _id(user_id: str, story: NewStory, now: datetime) -> str:
    parts = (user_id, str(story.date or now.date()), story.title.casefold(), story.url)
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()[:32]


class ChatReader(Protocol):
    """Something else that the bot adds with chat messages of its own kind."""

    def reads(self, text: str) -> bool: ...

    async def add_from_chat(self, user_id: str, text: str, sent_at: datetime) -> None: ...


class NewsStore:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        pusher: Pusher,
        others: tuple[ChatReader, ...] = (),
    ) -> None:
        self._session = sessions
        self._pusher = pusher
        self._others = others

    def reads(self, text: str) -> bool:
        """Whether a chat message is meant for a page, and not only for the chat."""
        return bool(read_stories(text)) or any(other.reads(text) for other in self._others)

    async def all(self, user_id: str) -> list[Story]:
        async with self._session() as session:
            rows = await session.scalars(
                select(StoryRow)
                .where(StoryRow.user_id == user_id)
                .order_by(StoryRow.added_at.desc())
            )
            return [to_story(row) for row in rows]

    async def unseen(self, user_id: str) -> int:
        count = select(func.count()).where(StoryRow.user_id == user_id, StoryRow.seen_at.is_(None))
        async with self._session() as session:
            return await session.scalar(count) or 0

    async def add(
        self, user_id: str, new: NewStory, now: datetime | None = None
    ) -> tuple[Story, bool]:
        """Returns the story, and whether it is new. `now` is when the bot sent it."""
        sent = now or datetime.now(UTC)
        row = StoryRow(
            id=_id(user_id, new, sent),
            user_id=user_id,
            title=new.title,
            what=new.what_happened,
            why=new.why_it_matters,
            source=new.source,
            url=new.url,
            topic=new.topic,
            importance=new.importance,
            day=new.date,
            added_at=datetime.now(UTC),
            seen_at=None,
            saved=False,
        )
        mine = StoryRow.user_id == user_id
        try:
            async with self._session.begin() as session:
                if known := await session.get(StoryRow, row.id):
                    return to_story(known), False
                hour_ago = row.added_at - timedelta(hours=1)
                recent = select(func.count()).where(mine, StoryRow.added_at > hour_ago)
                if (await session.scalar(recent) or 0) >= MAX_AN_HOUR:
                    raise HTTPException(429, f"That's more than {MAX_AN_HOUR} stories in an hour")
                count = await session.scalar(select(func.count()).where(mine)) or 0
                if count >= MAX_STORIES:
                    oldest = (
                        select(StoryRow)
                        .where(mine, StoryRow.saved.is_(False))
                        .order_by(StoryRow.added_at)
                        .limit(count - MAX_STORIES + 1)
                    )
                    for old in (await session.scalars(oldest)).all():
                        await session.delete(old)
                session.add(row)
        except IntegrityError:  # Sent twice at the same moment.
            async with self._session() as session:
                return to_story(await session.get(StoryRow, row.id)), False
        return to_story(row), True

    async def notify(self, user_id: str, story: Story) -> None:
        title = f"Important: {story.title}" if story.importance == "high" else story.title
        body = story.what or story.why or story.source or "Open it in Hisaab"
        await self._pusher.send(
            user_id, title, body, f"news-{story.id}", url=f"/#news/{story.id}", news=story.id
        )

    async def change(self, user_id: str, story_id: str, change: StoryChange) -> Story:
        async with self._session.begin() as session:
            row = await self._story(session, user_id, story_id)
            if change.seen is not None and change.seen != (row.seen_at is not None):
                row.seen_at = datetime.now(UTC) if change.seen else None
            if change.saved is not None:
                row.saved = change.saved
            return to_story(row)

    async def _story(self, session: AsyncSession, user_id: str, story_id: str) -> StoryRow:
        row = await session.get(StoryRow, story_id)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That story no longer exists")
        return row

    async def see(self, user_id: str, ids: list[str]) -> None:
        async with self._session.begin() as session:
            await session.execute(
                update(StoryRow)
                .where(
                    StoryRow.user_id == user_id, StoryRow.id.in_(ids), StoryRow.seen_at.is_(None)
                )
                .values(seen_at=datetime.now(UTC))
            )

    async def remove(self, user_id: str, story_id: str) -> None:
        async with self._session.begin() as session:
            await session.delete(await self._story(session, user_id, story_id))

    # The chat

    async def _read_up_to(self, user_id: str, message_id: int) -> None:
        async with self._session.begin() as session:
            await session.merge(NewsLinkRow(user_id=user_id, read_up_to=message_id))

    async def _ask_bot(self, user_id: str, gateway) -> None:
        """Asks the bot for news every day, the first time. See ask_again for later."""
        async with self._session() as session:
            link = await session.get(NewsLinkRow, user_id)
        if link and link.asked_at:
            return
        await asyncio.sleep(START_SECONDS)
        await gateway.send(INSTRUCTIONS)
        async with self._session.begin() as session:
            await session.merge(NewsLinkRow(user_id=user_id, asked_at=datetime.now(UTC)))

    async def due_to_ask(self) -> list[str]:
        """Whose bot was told about news, or started to send it, ASK_AGAIN ago or longer."""
        before = datetime.now(UTC) - ASK_AGAIN
        sending = (
            select(StoryRow.user_id)
            .group_by(StoryRow.user_id)
            .having(func.min(StoryRow.added_at) <= before)
        )
        due = or_(
            NewsLinkRow.asked_at <= before,
            and_(NewsLinkRow.asked_at.is_(None), NewsLinkRow.user_id.in_(sending)),
        )
        async with self._session() as session:
            return list(await session.scalars(select(NewsLinkRow.user_id).where(due)))

    async def ask_again(self, user_id: str, gateway) -> None:
        await gateway.send(INSTRUCTIONS)
        await self.asked(user_id, datetime.now(UTC))

    async def asked(self, user_id: str, when: datetime) -> None:
        async with self._session.begin() as session:
            await session.execute(
                update(NewsLinkRow).where(NewsLinkRow.user_id == user_id).values(asked_at=when)
            )

    async def read_chat(self, user_id: str, gateway) -> None:
        """Looks at what is new since the last time, also from while this was off.

        Adds the bot's stories. Your /start means that the bot has let you in, so it is asked for
        news then.
        """
        async with self._session() as session:
            link = await session.get(NewsLinkRow, user_id)
        messages, _ = await gateway.history(50)
        if not messages:
            return
        newest = max(m.id for m in messages)
        if link is None or link.read_up_to is None:
            # Only from now on. What is older has been read in the chat.
            just_now = datetime.now(UTC) - JUST_STARTED
            if any(m.outgoing and is_start(m.text) and m.sent_at > just_now for m in messages):
                await self._ask_bot(user_id, gateway)
            return await self._read_up_to(user_id, newest)
        for message in sorted(messages, key=lambda m: m.id):
            if message.id <= link.read_up_to:
                continue
            if not message.outgoing:
                for reader in (self, *self._others):
                    await reader.add_from_chat(user_id, message.text, message.sent_at)
            elif is_start(message.text):
                await self._ask_bot(user_id, gateway)
        if newest > link.read_up_to:
            await self._read_up_to(user_id, newest)

    async def add_from_chat(self, user_id: str, text: str, sent_at: datetime) -> None:
        for new in read_stories(text):
            try:
                story, is_new = await self.add(user_id, new, sent_at)
            except HTTPException:
                logger.warning("A bot is sending too much news")
                return
            if is_new:
                await self.notify(user_id, story)


# Every fortnight


async def ask_due(store: NewsStore, connections) -> None:
    for user_id in await store.due_to_ask():
        try:
            await store.ask_again(user_id, await connections.gateway(user_id))
        except Exception as error:  # Such as Telegram being disconnected.
            logger.warning("Could not ask for news again: %s", type(error).__name__)
            await store.asked(user_id, datetime.now(UTC) - ASK_AGAIN + RETRY)


async def ask_forever(store: NewsStore, connections) -> None:
    while True:
        try:
            await ask_due(store, connections)
        except Exception:
            logger.exception("Could not ask for news again")
        await asyncio.sleep(LOOK_EVERY_SECONDS)


# The page

router = APIRouter(prefix="/api/news", tags=["news"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_news(request: Request) -> NewsStore:
    return request.app.state.news


Me = Annotated[User, Depends(current_user)]
Store = Annotated[NewsStore, Depends(get_news)]


class Count(BaseModel):
    count: int


class Ids(BaseModel):
    ids: list[str] = Field(max_length=MAX_STORIES)


@router.get("")
async def everything(user: Me, store: Store) -> list[Story]:
    return await store.all(user.id)


@router.get("/unseen")
async def unseen(user: Me, store: Store) -> Count:
    return Count(count=await store.unseen(user.id))


@router.post("/seen", status_code=204, dependencies=changes)
async def see(body: Ids, user: Me, store: Store) -> None:
    await store.see(user.id, body.ids)


@router.patch("/{story_id}", dependencies=changes)
async def change(story_id: str, body: StoryChange, user: Me, store: Store) -> Story:
    return await store.change(user.id, story_id, body)


@router.delete("/{story_id}", status_code=204, dependencies=changes)
async def remove(story_id: str, user: Me, store: Store) -> None:
    await store.remove(user.id, story_id)
