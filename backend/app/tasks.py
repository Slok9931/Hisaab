"""Each person's tasks and sections, and the reminders for them."""

import asyncio
import calendar
import logging
import math
import re
import time
import uuid
from collections.abc import Container, Iterator
from datetime import UTC, date, datetime, timedelta
from itertools import islice, takewhile
from typing import Annotated, Literal, Self
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import JSON, Boolean, Date, DateTime, String, Text, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.looks import Colour, Icon
from app.push import Pusher

logger = logging.getLogger(__name__)

MAX_OPEN = 1000
MAX_SECTIONS = 50
SHOWN_COMPLETED = 300
REMIND_EVERY_SECONDS = 20
RETRY_FOR = timedelta(minutes=10)
TOO_LATE = timedelta(days=1)  # After a long outage, old reminders would only be noise.

# Repeating tasks. Each time is a task of its own. The one after today always exists already, so
# its reminder can be sent, and a day you miss never holds up the next.
PREPARE_EVERY_SECONDS = 10 * 60
MISSED = 7  # After a long time away, only this many missed ones are added at once.
MAX_LEAD = 31  # days before a task is due that its reminder can come
SHOWN_LATER = 100
SHOWN_DAYS = 400

WORKDAYS = [0, 1, 2, 3, 4]
# What decides when a task repeats. Changing it replaces the later ones.
RULE = ("repeat", "repeat_days", "repeat_until", "repeat_left")
# What the later ones copy when you change it.
SHARED = ("title", "notes", "section_id", "priority", "due_time", "timezone")

Repeat = Literal["none", "daily", "weekdays", "weekly", "monthly", "yearly"]


class SectionRow(Base):
    __tablename__ = "task_sections"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    name: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str | None] = mapped_column(String(20))  # not set on older ones
    colour: Mapped[str | None] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class TaskRow(Base):
    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    section_id: Mapped[str | None] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(Text)
    notes: Mapped[str] = mapped_column(Text, default="")
    steps: Mapped[list] = mapped_column(JSON, default=list)
    priority: Mapped[int] = mapped_column(default=0)
    # Dates and times are as on the person's own clock, in `timezone`.
    due_date: Mapped[date | None] = mapped_column(Date)
    due_time: Mapped[str | None] = mapped_column(String(5))
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    repeat: Mapped[str] = mapped_column(String(10), default="none")
    repeat_days: Mapped[list | None] = mapped_column(JSON)  # of a weekly one, 0 is Monday
    repeat_until: Mapped[date | None] = mapped_column(Date)
    repeat_left: Mapped[int | None]  # how many times in all from here, with this one
    series: Mapped[str | None] = mapped_column(String(32))  # shared by all times of one task
    # The day it falls on by its rule, even if you moved this one. Empty if that is `due_date`.
    slot: Mapped[date | None] = mapped_column(Date)
    # A monthly task for the 31st falls on the 28th in February, then on the 31st again.
    month_day: Mapped[int | None]
    remind_local: Mapped[str | None] = mapped_column(String(16))
    remind_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    reminded: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    next_id: Mapped[str | None] = mapped_column(String(32))  # Set once the next one was made.


class Step(BaseModel):
    text: str = Field(max_length=300)
    done: bool = False


class Section(BaseModel):
    id: str
    name: str
    icon: str
    colour: str


def to_section(row: SectionRow) -> Section:
    return Section(
        id=row.id, name=row.name, icon=row.icon or "folder", colour=row.colour or "accent"
    )


class SectionDetails(BaseModel):
    name: str = Field(max_length=80)
    icon: Icon = "folder"
    colour: Colour | Literal["accent"] = "accent"  # the theme's own colour

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Give the section a name")
        return value.strip()


class TaskChange(BaseModel):
    """Only the fields that are sent are changed."""

    title: str = Field("", max_length=500)
    notes: str = Field("", max_length=5000)
    section_id: str | None = Field(None, max_length=32)
    steps: list[Step] = Field([], max_length=50)
    priority: int = Field(0, ge=0, le=3)
    due_date: date | None = None
    due_time: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    timezone: str = Field("UTC", max_length=64)
    repeat: Repeat = "none"
    repeat_days: list[Annotated[int, Field(ge=0, le=6)]] | None = Field(None, max_length=7)
    repeat_until: date | None = None
    repeat_left: int | None = Field(None, ge=1, le=999)
    remind_local: str | None = None
    done: bool = False

    @field_validator("title")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Give the task a name")
        return value.strip()

    @field_validator("timezone")
    @classmethod
    def known(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ValueError, OSError, KeyError):
            raise ValueError("Unknown time zone") from None
        return value

    @field_validator("due_date", "repeat_until")
    @classmethod
    def sensible(cls, value: date | None) -> date | None:
        if value and not 2000 <= value.year <= 2200:
            raise ValueError("Choose another date")
        return value

    @field_validator("remind_local")
    @classmethod
    def local_time(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d", value):
            raise ValueError("Choose a day and a time for the reminder")
        if not 2000 <= datetime.fromisoformat(value).year <= 2200:
            raise ValueError("Choose another date")
        return value

    @field_validator("repeat_days")
    @classmethod
    def in_order(cls, value: list[int] | None) -> list[int] | None:
        return sorted(set(value)) if value else None

    @model_validator(mode="after")
    def one_end(self) -> Self:
        if self.repeat_until and self.repeat_left:
            raise ValueError("Choose either a last day or a number of times")
        return self


class Task(BaseModel):
    id: str
    section_id: str | None
    title: str
    notes: str
    steps: list[Step]
    priority: int
    due_date: date | None
    due_time: str | None
    repeat: Repeat
    repeat_days: list[int] | None
    repeat_until: date | None
    repeat_left: int | None
    remind_local: str | None
    series: str | None
    later: list[date] = []  # Coming days that don't have a task of their own yet.
    created_at: datetime
    completed_at: datetime | None


class Everything(BaseModel):
    sections: list[Section]
    tasks: list[Task]


class Snooze(BaseModel):
    minutes: int = Field(ge=1, le=7 * 24 * 60)


def _utc(value: datetime | None) -> datetime | None:
    """SQLite forgets the time zone."""
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


def to_task(row: TaskRow) -> Task:
    values = {name: getattr(row, name) for name in Task.model_fields if name != "later"}
    values["created_at"], values["completed_at"] = _utc(row.created_at), _utc(row.completed_at)
    if row.completed_at is None and row.next_id is None:
        end = datetime.now(ZoneInfo(row.timezone)).date() + timedelta(days=SHOWN_DAYS)
        coming = takewhile(lambda time: time[0] <= end, later_times(row))
        values["later"] = [day for day, _ in islice(coming, SHOWN_LATER)]
    return Task(**values)


def next_day(day: date, repeat: str, days: list[int] | None, month_day: int | None) -> date:
    if repeat == "weekdays" or (repeat == "weekly" and days):
        wanted = WORKDAYS if repeat == "weekdays" else days
        return next(d for n in range(1, 8) if (d := day + timedelta(days=n)).weekday() in wanted)
    if repeat in ("daily", "weekly"):
        return day + timedelta(days=1 if repeat == "daily" else 7)
    months = 12 if repeat == "yearly" else 1
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    last = calendar.monthrange(year, month + 1)[1]
    return date(year, month + 1, min(month_day or day.day, last))


def later_times(row: TaskRow) -> Iterator[tuple[date, int | None]]:
    """The days after this one, each with how many times are left from there."""
    day, left = row.slot or row.due_date, row.repeat_left
    while row.repeat != "none" and day and left != 1:
        day = next_day(day, row.repeat, row.repeat_days, row.month_day)
        if row.repeat_until and day > row.repeat_until:
            return
        left = left and left - 1
        yield day, left


def prepared_until(row: TaskRow) -> date:
    """Tasks have to exist up to this day, for their reminders to be sent."""
    lead = 0
    if row.remind_local and row.due_date:
        lead = (row.due_date - datetime.fromisoformat(row.remind_local).date()).days
    today = datetime.now(ZoneInfo(row.timezone)).date()
    return today + timedelta(days=min(max(lead, 0), MAX_LEAD))


class TaskStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def everything(self, user_id: str) -> Everything:
        await self.prepare(user_id)
        mine = select(TaskRow).where(TaskRow.user_id == user_id)
        async with self._session() as session:
            sections = await session.scalars(
                select(SectionRow)
                .where(SectionRow.user_id == user_id)
                .order_by(SectionRow.created_at)
            )
            still_open = await session.scalars(
                mine.where(TaskRow.completed_at.is_(None)).order_by(TaskRow.created_at)
            )
            completed = await session.scalars(
                mine.where(TaskRow.completed_at.is_not(None))
                .order_by(TaskRow.completed_at.desc())
                .limit(SHOWN_COMPLETED)
            )
            return Everything(
                sections=[to_section(s) for s in sections],
                tasks=[to_task(row) for row in (*still_open, *completed)],
            )

    # Sections

    async def _section(self, session: AsyncSession, user_id: str, section_id: str) -> SectionRow:
        row = await session.get(SectionRow, section_id)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That section no longer exists")
        return row

    async def add_section(self, user_id: str, details: SectionDetails) -> Section:
        async with self._session.begin() as session:
            count = select(func.count()).where(SectionRow.user_id == user_id)
            if (await session.scalar(count) or 0) >= MAX_SECTIONS:
                raise HTTPException(400, f"You can have up to {MAX_SECTIONS} sections")
            row = SectionRow(
                id=uuid.uuid4().hex,
                user_id=user_id,
                created_at=datetime.now(UTC),
                **details.model_dump(),
            )
            session.add(row)
            return to_section(row)

    async def change_section(
        self, user_id: str, section_id: str, details: SectionDetails
    ) -> Section:
        """Only what was sent is changed."""
        async with self._session.begin() as session:
            row = await self._section(session, user_id, section_id)
            for field, value in details.model_dump(exclude_unset=True).items():
                setattr(row, field, value)
            return to_section(row)

    async def remove_section(self, user_id: str, section_id: str) -> None:
        """Its tasks are kept, without a section."""
        async with self._session.begin() as session:
            row = await self._section(session, user_id, section_id)
            await session.execute(
                update(TaskRow)
                .where(TaskRow.user_id == user_id, TaskRow.section_id == section_id)
                .values(section_id=None)
            )
            await session.delete(row)

    # Tasks

    async def _task(self, session: AsyncSession, user_id: str, task_id: str) -> TaskRow:
        row = await session.get(TaskRow, task_id, with_for_update=True)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That task no longer exists")
        return row

    async def add(self, user_id: str, change: TaskChange) -> Task:
        async with self._session.begin() as session:
            count = select(func.count()).where(
                TaskRow.user_id == user_id, TaskRow.completed_at.is_(None)
            )
            if (await session.scalar(count) or 0) >= MAX_OPEN:
                raise HTTPException(400, f"You can have up to {MAX_OPEN} open tasks")
            row = TaskRow(
                id=uuid.uuid4().hex,
                user_id=user_id,
                title="",
                notes="",
                steps=[],
                priority=0,
                timezone="UTC",
                repeat="none",
                reminded=False,
                created_at=datetime.now(UTC),
            )
            await self._apply(session, row, change)
            session.add(row)
            return to_task(row)

    async def change(self, user_id: str, task_id: str, change: TaskChange) -> Task:
        async with self._session.begin() as session:
            row = await self._task(session, user_id, task_id)
            await self._apply(session, row, change)
            return to_task(row)

    async def _apply(self, session: AsyncSession, row: TaskRow, change: TaskChange) -> None:
        values = change.model_dump(exclude_unset=True)
        done = values.pop("done", None)
        if values.get("section_id"):
            await self._section(session, row.user_id, values["section_id"])
        before = {name: getattr(row, name) for name in TaskChange.model_fields if name != "done"}
        old_slot = row.slot or row.due_date
        for name, value in values.items():
            setattr(row, name, value)
        if row.due_date is None:
            row.due_time, row.repeat, row.month_day = None, "none", None
        elif before["due_date"] != row.due_date or row.month_day is None:
            row.month_day = row.due_date.day
        if row.repeat == "none":
            row.repeat_until = row.repeat_left = None
        if row.repeat != "weekly":
            row.repeat_days = None
        if row.repeat_until and row.repeat_left:
            raise HTTPException(422, "Choose either a last day or a number of times")

        changed = {name for name, value in before.items() if getattr(row, name) != value}
        followed = row.next_id is not None
        if not followed and "due_date" in changed:
            row.slot = row.due_date  # The later ones move along.
        self._schedule(row)
        taken: set[date] = set()
        if followed and row.series and row.completed_at is None:
            if changed.intersection(RULE):
                for later in await self._later(session, row, old_slot):
                    if later.completed_at is None:
                        await session.delete(later)
                    else:
                        taken.add(later.slot)
                row.next_id, row.slot = None, row.due_date
            else:
                await self._share(session, row, old_slot, before, changed)
        if done is True and row.completed_at is None:
            row.completed_at = datetime.now(UTC)
        elif done is False and row.completed_at is not None:
            await self._reopen(session, row)
        self._prepare(session, row, taken)

    async def _later(self, session: AsyncSession, row: TaskRow, slot: date | None) -> list[TaskRow]:
        """The ones after this day that already exist."""
        if row.series is None or slot is None:
            return []
        query = select(TaskRow).where(
            TaskRow.user_id == row.user_id, TaskRow.series == row.series, TaskRow.slot > slot
        )
        return list(await session.scalars(query.with_for_update()))

    async def _share(
        self, session: AsyncSession, row: TaskRow, slot: date, before: dict, changed: set[str]
    ) -> None:
        """Copies a change to the later ones. Moving one to another day only concerns that one."""
        names = changed.intersection(SHARED)
        steps = [step["text"] for step in row.steps]
        new_steps = steps != [step["text"] for step in before["steps"]]
        reminder = "remind_local" in changed and "due_date" not in changed
        if not (names or new_steps or reminder):
            return
        for later in await self._later(session, row, slot):
            if later.completed_at is not None:
                continue
            for name in names:
                setattr(later, name, getattr(row, name))
            if new_steps:
                later.steps = [{"text": text, "done": False} for text in steps]
            if reminder and later.due_date:
                later.remind_local = self._moved_reminder(row, later.due_date)
            self._schedule(later)

    @staticmethod
    def _moved_reminder(row: TaskRow, due: date) -> str | None:
        if row.remind_local is None:
            return None
        moved = datetime.fromisoformat(row.remind_local) + (due - row.due_date)
        return moved.isoformat(timespec="minutes")

    def _schedule(self, row: TaskRow) -> None:
        """Works out the moment of the reminder from the person's own clock."""
        moment = None
        if row.remind_local:
            local = datetime.fromisoformat(row.remind_local).replace(tzinfo=ZoneInfo(row.timezone))
            moment = local.astimezone(UTC)
        if moment != _utc(row.remind_at):
            row.remind_at = moment
            # One set for the past is never sent.
            row.reminded = moment is not None and moment < datetime.now(UTC) - timedelta(minutes=1)

    def _prepare(
        self,
        session: AsyncSession,
        row: TaskRow,
        taken: Container[date] = (),
        always: bool = False,
    ) -> None:
        """Adds the next times of a repeating task once they are needed.

        That is when this one is done, or its day has come. `taken` days have a task already.
        """
        until = prepared_until(row)
        needed = (
            always or row.completed_at is not None or (row.slot or row.due_date or until) <= until
        )
        if row.next_id is not None or row.repeat == "none" or row.due_date is None or not needed:
            return
        times = []
        for day, left in later_times(row):
            if day in taken:
                continue
            times.append((day, left))
            if day > until:
                break
        today = datetime.now(ZoneInfo(row.timezone)).date()
        missed = sum(day < today for day, _ in times)
        times = times[max(missed - MISSED, 0) :]
        if not times:
            return
        row.series = row.series or row.id
        row.slot = row.slot or row.due_date
        previous = row
        for day, left in times:
            following = TaskRow(
                id=uuid.uuid4().hex,
                user_id=row.user_id,
                section_id=row.section_id,
                title=row.title,
                notes=row.notes,
                steps=[step | {"done": False} for step in row.steps],
                priority=row.priority,
                due_date=day,
                due_time=row.due_time,
                timezone=row.timezone,
                repeat=row.repeat,
                repeat_days=row.repeat_days,
                repeat_until=row.repeat_until,
                repeat_left=left,
                series=row.series,
                slot=day,
                month_day=row.month_day,
                remind_local=self._moved_reminder(row, day),
                reminded=False,
                created_at=datetime.now(UTC),
            )
            self._schedule(following)
            session.add(following)
            previous.next_id = following.id
            previous = following

    async def prepare(self, user_id: str | None = None) -> None:
        """Adds what repeating tasks need for today and what comes next, for one person or all."""
        query = select(TaskRow).where(TaskRow.repeat != "none", TaskRow.next_id.is_(None))
        if user_id is not None:
            query = query.where(TaskRow.user_id == user_id)
        async with self._session() as session:
            last_ones = (await session.scalars(query)).all()
        for last in last_ones:
            day = last.slot or last.due_date
            if last.completed_at is None and (day is None or day > prepared_until(last)):
                continue
            if next(later_times(last), None) is None:
                continue  # It has ended.
            async with self._session.begin() as session:
                # Locked and read again, as another request may have done it meanwhile.
                if row := await session.get(TaskRow, last.id, with_for_update=True):
                    self._prepare(session, row)

    async def _reopen(self, session: AsyncSession, row: TaskRow) -> None:
        """Takes back the next one if it was only added because this one was done early."""
        row.completed_at = None
        if row.next_id is None or (row.slot or row.due_date or date.min) <= prepared_until(row):
            return
        following = await session.get(TaskRow, row.next_id, with_for_update=True)
        if following and following.user_id == row.user_id:
            if following.completed_at is None and following.next_id is None:
                await session.delete(following)
                row.next_id = None

    async def snooze(self, user_id: str, task_id: str, minutes: int) -> Task:
        async with self._session.begin() as session:
            row = await self._task(session, user_id, task_id)
            local = datetime.now(ZoneInfo(row.timezone)) + timedelta(minutes=minutes)
            row.remind_local = local.replace(tzinfo=None).isoformat(timespec="minutes")
            self._schedule(row)
            row.reminded = False
            return to_task(row)

    async def remove(self, user_id: str, task_id: str, later: bool = False) -> None:
        """Of a repeating task, only this time, or also all `later` ones."""
        async with self._session.begin() as session:
            row = await self._task(session, user_id, task_id)
            if later:
                for other in await self._later(session, row, row.slot):
                    if other.completed_at is None:
                        await session.delete(other)
            elif row.completed_at is None:
                self._prepare(session, row, always=True)
            await session.delete(row)

    async def remove_completed(self, user_id: str) -> None:
        async with self._session.begin() as session:
            await session.execute(
                delete(TaskRow).where(TaskRow.user_id == user_id, TaskRow.completed_at.is_not(None))
            )

    # Reminders

    async def take_due_reminders(self) -> list[TaskRow]:
        """Marks them as sent. Each goes to one caller only, even with several servers."""
        now = datetime.now(UTC)
        waiting = (
            TaskRow.remind_at <= now, TaskRow.reminded.is_(False), TaskRow.completed_at.is_(None)
        )  # fmt: skip
        async with self._session() as session:
            rows = (await session.scalars(select(TaskRow).where(*waiting).limit(100))).all()
        taken = []
        for row in rows:
            async with self._session.begin() as session:
                claim = update(TaskRow).where(TaskRow.id == row.id, *waiting).values(reminded=True)
                if (await session.execute(claim)).rowcount and _utc(row.remind_at) > now - TOO_LATE:
                    taken.append(row)
        return taken

    async def give_back(self, row: TaskRow) -> None:
        """Tries a reminder again later, unless it has been changed meanwhile."""
        async with self._session.begin() as session:
            await session.execute(
                update(TaskRow)
                .where(TaskRow.id == row.id, TaskRow.remind_at == row.remind_at)
                .values(reminded=False)
            )


def describe(row: TaskRow) -> str:
    if row.due_date is None:
        return "Reminder"
    text = f"Due {row.due_date:%a} {row.due_date.day} {row.due_date:%b}"
    if row.due_time:
        hour, minute = map(int, row.due_time.split(":"))
        text += f" at {hour % 12 or 12}:{minute:02} {'PM' if hour >= 12 else 'AM'}"
    return text


async def send_reminders(store: TaskStore, pusher: Pusher) -> None:
    async def send(row: TaskRow) -> None:
        address = f"/#tasks/{row.id}"
        sent = await pusher.send(
            row.user_id, row.title, describe(row), f"task-{row.id}", url=address, task=row.id
        )
        if not sent and _utc(row.remind_at) > datetime.now(UTC) - RETRY_FOR:
            await store.give_back(row)

    await asyncio.gather(*(send(row) for row in await store.take_due_reminders()))


async def remind_forever(store: TaskStore, pusher: Pusher) -> None:
    prepared = -math.inf
    while True:
        try:
            if time.monotonic() - prepared > PREPARE_EVERY_SECONDS:
                prepared = time.monotonic()
                await store.prepare()
        except Exception:
            logger.exception("Could not prepare repeating tasks")
        try:
            await send_reminders(store, pusher)
        except Exception:
            logger.exception("Could not send reminders")
        await asyncio.sleep(REMIND_EVERY_SECONDS)


router = APIRouter(prefix="/api/tasks", tags=["tasks"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_tasks(request: Request) -> TaskStore:
    return request.app.state.tasks


@router.get("")
async def everything(
    user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> Everything:
    return await store.everything(user.id)


@router.post("", status_code=201, dependencies=changes)
async def add(
    body: TaskChange, user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> Task:
    if not body.title:
        raise HTTPException(422, "Give the task a name")
    return await store.add(user.id, body)


@router.post("/sections", status_code=201, dependencies=changes)
async def add_section(
    body: SectionDetails, user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> Section:
    return await store.add_section(user.id, body)


@router.patch("/sections/{section_id}", dependencies=changes)
async def change_section(
    section_id: str,
    body: SectionDetails,
    user: User = Depends(current_user),
    store: TaskStore = Depends(get_tasks),
) -> Section:
    return await store.change_section(user.id, section_id, body)


@router.delete("/sections/{section_id}", status_code=204, dependencies=changes)
async def remove_section(
    section_id: str, user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> None:
    await store.remove_section(user.id, section_id)


@router.delete("/completed", status_code=204, dependencies=changes)
async def remove_completed(
    user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> None:
    await store.remove_completed(user.id)


@router.patch("/{task_id}", dependencies=changes)
async def change(
    task_id: str,
    body: TaskChange,
    user: User = Depends(current_user),
    store: TaskStore = Depends(get_tasks),
) -> Task:
    return await store.change(user.id, task_id, body)


@router.post("/{task_id}/snooze", dependencies=changes)
async def snooze(
    task_id: str,
    body: Snooze,
    user: User = Depends(current_user),
    store: TaskStore = Depends(get_tasks),
) -> Task:
    return await store.snooze(user.id, task_id, body.minutes)


@router.delete("/{task_id}", status_code=204, dependencies=changes)
async def remove(
    task_id: str,
    later: bool = False,
    user: User = Depends(current_user),
    store: TaskStore = Depends(get_tasks),
) -> None:
    await store.remove(user.id, task_id, later)
