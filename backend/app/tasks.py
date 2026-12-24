"""Each person's tasks and sections, and the reminders for them."""

import asyncio
import calendar
import logging
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import JSON, Boolean, Date, DateTime, String, Text, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.push import Pusher

logger = logging.getLogger(__name__)

MAX_OPEN = 1000
MAX_SECTIONS = 50
SHOWN_COMPLETED = 300
REMIND_EVERY_SECONDS = 20
RETRY_FOR = timedelta(minutes=10)
TOO_LATE = timedelta(days=1)  # After a long outage, old reminders would only be noise.

Repeat = Literal["none", "daily", "weekdays", "weekly", "monthly", "yearly"]


class SectionRow(Base):
    __tablename__ = "task_sections"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    name: Mapped[str] = mapped_column(String(80))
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
    # A monthly task for the 31st falls on the 28th in February, then on the 31st again.
    month_day: Mapped[int | None]
    remind_local: Mapped[str | None] = mapped_column(String(16))
    remind_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    reminded: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    next_id: Mapped[str | None] = mapped_column(String(32))  # what a repeating task became


class Step(BaseModel):
    text: str = Field(max_length=300)
    done: bool = False


class Section(BaseModel):
    id: str
    name: str


class SectionName(BaseModel):
    name: str = Field(max_length=80)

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

    @field_validator("due_date")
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
    remind_local: str | None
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
    values = {name: getattr(row, name) for name in Task.model_fields}
    values["created_at"], values["completed_at"] = _utc(row.created_at), _utc(row.completed_at)
    return Task(**values)


def next_due(due: date, repeat: str, month_day: int | None, today: date) -> date:
    """The next time a repeating task is due. Occurrences you missed are skipped."""
    if repeat in ("daily", "weekdays"):
        following = max(due, today) + timedelta(days=1)
        while repeat == "weekdays" and following.weekday() >= 5:
            following += timedelta(days=1)
        return following
    if repeat == "weekly":
        weeks = max((today - due).days // 7, 0) + 1
        return due + timedelta(weeks=weeks)
    months = 12 if repeat == "yearly" else 1
    following = due
    count = 0
    while following <= max(due, today):
        count += months
        year, month = divmod(due.year * 12 + due.month - 1 + count, 12)
        last = calendar.monthrange(year, month + 1)[1]
        following = date(year, month + 1, min(month_day or due.day, last))
    return following


class TaskStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def everything(self, user_id: str) -> Everything:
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
                sections=[Section(id=s.id, name=s.name) for s in sections],
                tasks=[to_task(row) for row in (*still_open, *completed)],
            )

    # Sections

    async def _section(self, session: AsyncSession, user_id: str, section_id: str) -> SectionRow:
        row = await session.get(SectionRow, section_id)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That section no longer exists")
        return row

    async def add_section(self, user_id: str, name: str) -> Section:
        async with self._session.begin() as session:
            count = select(func.count()).where(SectionRow.user_id == user_id)
            if (await session.scalar(count) or 0) >= MAX_SECTIONS:
                raise HTTPException(400, f"You can have up to {MAX_SECTIONS} sections")
            row = SectionRow(
                id=uuid.uuid4().hex, user_id=user_id, name=name, created_at=datetime.now(UTC)
            )
            session.add(row)
            return Section(id=row.id, name=name)

    async def rename_section(self, user_id: str, section_id: str, name: str) -> Section:
        async with self._session.begin() as session:
            (await self._section(session, user_id, section_id)).name = name
            return Section(id=section_id, name=name)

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
        for name, value in values.items():
            setattr(row, name, value)
        if row.due_date is None:
            row.due_time, row.repeat, row.month_day = None, "none", None
        elif "due_date" in values or row.month_day is None:
            row.month_day = row.due_date.day
        self._schedule(row)
        if done is True and row.completed_at is None:
            self._complete(session, row)
        elif done is False and row.completed_at is not None:
            await self._reopen(session, row)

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

    def _complete(self, session: AsyncSession, row: TaskRow) -> None:
        now = datetime.now(UTC)
        row.completed_at = now
        if row.repeat == "none" or row.due_date is None:
            return
        today = now.astimezone(ZoneInfo(row.timezone)).date()
        due = next_due(row.due_date, row.repeat, row.month_day, today)
        remind = None
        if row.remind_local:
            moved = datetime.fromisoformat(row.remind_local) + (due - row.due_date)
            remind = moved.isoformat(timespec="minutes")
        following = TaskRow(
            id=uuid.uuid4().hex,
            user_id=row.user_id,
            section_id=row.section_id,
            title=row.title,
            notes=row.notes,
            steps=[step | {"done": False} for step in row.steps],
            priority=row.priority,
            due_date=due,
            due_time=row.due_time,
            timezone=row.timezone,
            repeat=row.repeat,
            month_day=row.month_day,
            remind_local=remind,
            reminded=False,
            created_at=now,
        )
        self._schedule(following)
        session.add(following)
        row.next_id = following.id

    async def _reopen(self, session: AsyncSession, row: TaskRow) -> None:
        """Also takes back the next occurrence, so that undoing doesn't leave two."""
        row.completed_at = None
        if row.next_id:
            await session.execute(
                delete(TaskRow).where(
                    TaskRow.id == row.next_id,
                    TaskRow.user_id == row.user_id,
                    TaskRow.completed_at.is_(None),
                )
            )
            row.next_id = None

    async def snooze(self, user_id: str, task_id: str, minutes: int) -> Task:
        async with self._session.begin() as session:
            row = await self._task(session, user_id, task_id)
            local = datetime.now(ZoneInfo(row.timezone)) + timedelta(minutes=minutes)
            row.remind_local = local.replace(tzinfo=None).isoformat(timespec="minutes")
            self._schedule(row)
            row.reminded = False
            return to_task(row)

    async def remove(self, user_id: str, task_id: str) -> None:
        async with self._session.begin() as session:
            await session.delete(await self._task(session, user_id, task_id))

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
    while True:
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
    body: SectionName, user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> Section:
    return await store.add_section(user.id, body.name)


@router.patch("/sections/{section_id}", dependencies=changes)
async def rename_section(
    section_id: str,
    body: SectionName,
    user: User = Depends(current_user),
    store: TaskStore = Depends(get_tasks),
) -> Section:
    return await store.rename_section(user.id, section_id, body.name)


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
    task_id: str, user: User = Depends(current_user), store: TaskStore = Depends(get_tasks)
) -> None:
    await store.remove(user.id, task_id)
