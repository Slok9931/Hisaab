"""Habits: what you want to do regularly, and on which days you did.

Unlike a repeating task, a missed day doesn't wait for you. It is only a gap.
"""

import asyncio
import logging
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import JSON, Date, DateTime, String, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.looks import Colour, Icon
from app.push import Pusher
from app.tasks import REMIND_EVERY_SECONDS, RETRY_FOR, TimeZone, _utc

logger = logging.getLogger(__name__)

MAX_HABITS = 50
MAX_COUNT = 100_000
SHOWN_DAYS = 3 * 366


class HabitRow(Base):
    __tablename__ = "habits"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    name: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str] = mapped_column(String(20))
    colour: Mapped[str] = mapped_column(String(20))
    goal: Mapped[int]  # a day
    unit: Mapped[str] = mapped_column(String(20))
    # On these weekdays (0 is Monday), or on any days but this many a week, or else every day.
    weekdays: Mapped[list | None] = mapped_column(JSON(none_as_null=True))
    per_week: Mapped[int | None]
    remind_time: Mapped[str | None] = mapped_column(String(5))  # on the person's own clock
    timezone: Mapped[str] = mapped_column(String(64))
    remind_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class MarkRow(Base):
    """How often it was done on a day."""

    __tablename__ = "habit_marks"

    habit_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    count: Mapped[int]


class HabitChange(BaseModel):
    """Only the fields that are sent are changed."""

    name: str = Field("", max_length=80)
    icon: Icon = "goal"
    colour: Colour = "green"
    goal: int = Field(1, ge=1, le=MAX_COUNT)
    unit: str = Field("", max_length=20)
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] | None = Field(None, max_length=7)
    per_week: int | None = Field(None, ge=1, le=7)
    remind_time: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    timezone: TimeZone = "UTC"

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Give the habit a name")
        return value.strip()

    @field_validator("unit")
    @classmethod
    def trimmed(cls, value: str) -> str:
        return value.strip()

    @field_validator("weekdays")
    @classmethod
    def in_order(cls, value: list[int] | None) -> list[int] | None:
        return sorted(set(value)) if value and len(set(value)) < 7 else None


class Habit(BaseModel):
    id: str
    name: str
    icon: str
    colour: str
    goal: int
    unit: str
    weekdays: list[int] | None
    per_week: int | None
    remind_time: str | None
    started: date
    marks: dict[date, int] = {}


Count = Annotated[int, Field(ge=0, le=MAX_COUNT)]


class Mark(BaseModel):
    count: Count


class Marks(BaseModel):
    """Many days at once. 0 takes one back."""

    marks: dict[date, Count] = Field(max_length=SHOWN_DAYS + 2)


def to_habit(row: HabitRow, marks: dict[date, int]) -> Habit:
    values = {n: getattr(row, n) for n in Habit.model_fields if n not in ("started", "marks")}
    started = _utc(row.created_at).astimezone(ZoneInfo(row.timezone)).date()
    return Habit(**values, started=started, marks=marks)


def next_reminder(row: HabitRow, after: datetime) -> datetime | None:
    """The first moment after this one."""
    if row.remind_time is None:
        return None
    zone = ZoneInfo(row.timezone)
    hour, minute = map(int, row.remind_time.split(":"))
    today = after.astimezone(zone).date()
    for n in range(9):
        day = today + timedelta(days=n)
        moment = datetime(day.year, day.month, day.day, hour, minute, tzinfo=zone).astimezone(UTC)
        if moment > after and (row.weekdays is None or day.weekday() in row.weekdays):
            return moment
    return None


def reminder_text(row: HabitRow, week: dict[date, int], today: date) -> str | None:
    """What to say, or nothing if it is done already. `week` has the marks since Monday."""
    count = week.get(today, 0)
    if count >= row.goal:
        return None
    unit = f" {row.unit}" if row.unit else ""
    if row.per_week:
        done = sum(n >= row.goal for n in week.values())
        if done >= row.per_week:
            return None
        return f"{done} of {row.per_week} times this week"
    if row.goal > 1:
        return f"{count} of {row.goal}{unit} so far" if count else f"{row.goal}{unit} today"
    return "Time for today's"


class HabitStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def all(self, user_id: str) -> list[Habit]:
        since = datetime.now(UTC).date() - timedelta(days=SHOWN_DAYS)
        async with self._session() as session:
            rows = await session.scalars(
                select(HabitRow).where(HabitRow.user_id == user_id).order_by(HabitRow.created_at)
            )
            marks: dict[str, dict[date, int]] = {}
            for mark in await session.scalars(
                select(MarkRow).where(MarkRow.user_id == user_id, MarkRow.day >= since)
            ):
                marks.setdefault(mark.habit_id, {})[mark.day] = mark.count
            return [to_habit(row, marks.get(row.id, {})) for row in rows]

    async def _habit(self, session: AsyncSession, user_id: str, habit_id: str) -> HabitRow:
        row = await session.get(HabitRow, habit_id, with_for_update=True)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That habit no longer exists")
        return row

    async def add(self, user_id: str, change: HabitChange) -> str:
        async with self._session.begin() as session:
            count = select(func.count()).where(HabitRow.user_id == user_id)
            if (await session.scalar(count) or 0) >= MAX_HABITS:
                raise HTTPException(400, f"You can have up to {MAX_HABITS} habits")
            now = datetime.now(UTC)
            row = HabitRow(id=uuid.uuid4().hex, user_id=user_id, created_at=now)
            self._apply(row, change.model_dump())
            session.add(row)
            return row.id

    async def change(self, user_id: str, habit_id: str, change: HabitChange) -> None:
        async with self._session.begin() as session:
            row = await self._habit(session, user_id, habit_id)
            self._apply(row, change.model_dump(exclude_unset=True))

    @staticmethod
    def _apply(row: HabitRow, values: dict) -> None:
        for name, value in values.items():
            setattr(row, name, value)
        if row.weekdays and row.per_week:
            raise HTTPException(422, "Choose either certain days or a number of times a week")
        if values.keys() & {"remind_time", "weekdays", "timezone"}:
            row.remind_at = next_reminder(row, datetime.now(UTC))

    async def mark(self, user_id: str, habit_id: str, marks: dict[date, int]) -> None:
        today = datetime.now(UTC).date()
        first, last = today - timedelta(days=SHOWN_DAYS), today + timedelta(days=1)
        # Some time zones are a day ahead.
        if any(day > last for day in marks):
            raise HTTPException(422, "Choose a day that has come already")
        if any(day < first for day in marks):
            raise HTTPException(422, "Choose a day in the last three years")
        async with self._session.begin() as session:
            # Locked, so that two marks for the same day come one after the other.
            await self._habit(session, user_id, habit_id)
            query = select(MarkRow).where(MarkRow.habit_id == habit_id, MarkRow.day.in_(marks))
            known = {row.day: row for row in await session.scalars(query)}
            for day, count in marks.items():
                row = known.get(day)
                if row is None and count:
                    session.add(MarkRow(habit_id=habit_id, day=day, user_id=user_id, count=count))
                elif row is not None and count:
                    row.count = count
                elif row is not None:
                    await session.delete(row)

    async def remove(self, user_id: str, habit_id: str) -> None:
        async with self._session.begin() as session:
            row = await self._habit(session, user_id, habit_id)
            await session.execute(delete(MarkRow).where(MarkRow.habit_id == habit_id))
            await session.delete(row)

    # Reminders

    async def take_due_reminders(self) -> list[tuple[HabitRow, str]]:
        """With what to say. Each goes to one caller only, and is set to its next time."""
        now = datetime.now(UTC)
        async with self._session() as session:
            query = select(HabitRow).where(HabitRow.remind_at <= now).limit(100)
            rows = (await session.scalars(query)).all()
        taken = []
        for row in rows:
            async with self._session.begin() as session:
                claim = (
                    update(HabitRow)
                    .where(HabitRow.id == row.id, HabitRow.remind_at == row.remind_at)
                    .values(remind_at=next_reminder(row, now))
                )
                if not (await session.execute(claim)).rowcount:
                    continue
                zone = ZoneInfo(row.timezone)
                today = now.astimezone(zone).date()
                if _utc(row.remind_at).astimezone(zone).date() != today:
                    continue  # The server was down. That day is over.
                monday = today - timedelta(days=today.weekday())
                marks = await session.scalars(
                    select(MarkRow).where(MarkRow.habit_id == row.id, MarkRow.day >= monday)
                )
                text = reminder_text(row, {m.day: m.count for m in marks}, today)
                if text:
                    taken.append((row, text))
        return taken

    async def give_back(self, row: HabitRow) -> None:
        """Tries a reminder again, unless its time was changed meanwhile."""
        async with self._session.begin() as session:
            await session.execute(
                update(HabitRow)
                .where(HabitRow.id == row.id, HabitRow.remind_time == row.remind_time)
                .values(remind_at=row.remind_at)
            )


async def send_reminders(store: HabitStore, pusher: Pusher) -> None:
    async def send(row: HabitRow, text: str) -> None:
        sent = await pusher.send(
            row.user_id, row.name, text, f"habit-{row.id}", url="/#tasks/habits"
        )
        if not sent and _utc(row.remind_at) > datetime.now(UTC) - RETRY_FOR:
            await store.give_back(row)

    await asyncio.gather(*(send(*reminder) for reminder in await store.take_due_reminders()))


async def remind_forever(store: HabitStore, pusher: Pusher) -> None:
    while True:
        try:
            await send_reminders(store, pusher)
        except Exception:
            logger.exception("Could not send reminders about habits")
        await asyncio.sleep(REMIND_EVERY_SECONDS)


router = APIRouter(prefix="/api/habits", tags=["habits"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_habits(request: Request) -> HabitStore:
    return request.app.state.habits


Me = Annotated[User, Depends(current_user)]
Store = Annotated[HabitStore, Depends(get_habits)]


@router.get("")
async def everything(user: Me, store: Store) -> list[Habit]:
    return await store.all(user.id)


@router.post("", status_code=201, dependencies=changes)
async def add(body: HabitChange, user: Me, store: Store) -> dict[str, str]:
    if not body.name:
        raise HTTPException(422, "Give the habit a name")
    return {"id": await store.add(user.id, body)}


@router.patch("/{habit_id}", status_code=204, dependencies=changes)
async def change(habit_id: str, body: HabitChange, user: Me, store: Store) -> None:
    await store.change(user.id, habit_id, body)


@router.put("/{habit_id}/marks/{day}", status_code=204, dependencies=changes)
async def mark(habit_id: str, day: date, body: Mark, user: Me, store: Store) -> None:
    await store.mark(user.id, habit_id, {day: body.count})


@router.put("/{habit_id}/marks", status_code=204, dependencies=changes)
async def mark_many(habit_id: str, body: Marks, user: Me, store: Store) -> None:
    await store.mark(user.id, habit_id, body.marks)


@router.delete("/{habit_id}", status_code=204, dependencies=changes)
async def remove(habit_id: str, user: Me, store: Store) -> None:
    await store.remove(user.id, habit_id)
