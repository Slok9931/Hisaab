"""For your own scripts and assistants: food, a day's numbers, tasks, habits and job applications.

A program sends a token as `Authorization: Bearer ...`, which you make under Settings. Only its
hash is kept, there is one per person, and it can do nothing but what is listed here.
"""

import hashlib
import secrets
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, String, delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.fitness import SHOWN_FOOD, Food, FoodFields, Goals, _check_day
from app.habits import Habit
from app.jobs import Job, JobChange, Stage
from app.tasks import Everything, Task, TaskChange

PREFIX = "hsb_"  # So that a token is recognised if it turns up where it shouldn't.
NOTE_USE_AFTER = timedelta(minutes=1)


class TokenRow(Base):
    __tablename__ = "api_tokens"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    hash: Mapped[str] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TokenInfo(BaseModel):
    created_at: datetime
    used_at: datetime | None


class NewToken(TokenInfo):
    token: str  # Shown this once.


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _utc(value: datetime | None) -> datetime | None:
    """SQLite forgets the time zone."""
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


class TokenStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def info(self, user_id: str) -> TokenInfo | None:
        async with self._session() as session:
            row = await session.get(TokenRow, user_id)
        if row is None:
            return None
        return TokenInfo(created_at=_utc(row.created_at), used_at=_utc(row.used_at))

    async def create(self, user_id: str) -> NewToken:
        """Replaces the one before, which stops working."""
        token, now = PREFIX + secrets.token_urlsafe(32), datetime.now(UTC)
        async with self._session.begin() as session:
            await session.merge(
                TokenRow(user_id=user_id, hash=_hash(token), created_at=now, used_at=None)
            )
        return NewToken(token=token, created_at=now, used_at=None)

    async def revoke(self, user_id: str) -> None:
        async with self._session.begin() as session:
            await session.execute(delete(TokenRow).where(TokenRow.user_id == user_id))

    async def owner(self, token: str) -> str | None:
        async with self._session.begin() as session:
            row = await session.scalar(select(TokenRow).where(TokenRow.hash == _hash(token)))
            if row is None:
                return None
            now = datetime.now(UTC)
            if row.used_at is None or now - _utc(row.used_at) > NOTE_USE_AFTER:
                row.used_at = now
            return row.user_id


# Making the token, which takes being signed in

settings_router = APIRouter(prefix="/api/token", tags=["api"])
changes = [Depends(require_app_request)]
Me = Annotated[User, Depends(current_user)]


@settings_router.get("")
async def token_info(request: Request, user: Me) -> TokenInfo | None:
    return await request.app.state.tokens.info(user.id)


@settings_router.post("", status_code=201, dependencies=changes)
async def create_token(request: Request, response: Response, user: Me) -> NewToken:
    response.headers["Cache-Control"] = "no-store"
    return await request.app.state.tokens.create(user.id)


@settings_router.delete("", status_code=204, dependencies=changes)
async def revoke_token(request: Request, user: Me) -> None:
    await request.app.state.tokens.revoke(user.id)


# What the token can do

bearer = HTTPBearer(auto_error=False)


async def token_owner(
    request: Request,
    response: Response,
    sent: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> str:
    """The signed-in cookie doesn't count here, so other sites can't use these."""
    user_id = await request.app.state.tokens.owner(sent.credentials) if sent else None
    if user_id is None:
        raise HTTPException(401, "Send a valid API token", {"WWW-Authenticate": "Bearer"})
    response.headers["Cache-Control"] = "no-store"
    return user_id


Owner = Annotated[str, Depends(token_owner)]
ItemId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]
router = APIRouter(prefix="/api/v1", tags=["api"])


class NewFood(FoodFields):
    """`date` rather than `day`. The same `id` again replaces it, and DELETE takes it back."""

    model_config = ConfigDict(extra="forbid")  # A misspelt field would be lost without a word.

    day: date = Field(alias="date")
    id: str | None = Field(None, pattern=r"^[0-9a-f]{32}$")


class Totals(BaseModel):
    kcal: int
    protein: float
    carbs: float
    fat: float


class Day(BaseModel):
    date: date
    totals: Totals
    goals: Goals
    entries: list[Food]


class Card(BaseModel):
    id: str
    company: str
    role: str
    stage: Stage


class Move(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: Stage


def _card(job: Job) -> Card:
    return Card(id=job.id, company=job.company, role=job.role, stage=job.stage)


@router.post("/food", status_code=201)
async def add_food(body: NewFood, request: Request, user_id: Owner) -> Food:
    _check_day(body.day, SHOWN_FOOD)
    item_id = body.id or uuid.uuid4().hex
    fields = FoodFields(**body.model_dump(exclude={"id"}))
    await request.app.state.fitness.put("food", user_id, item_id, fields)
    return Food(id=item_id, **fields.model_dump())


@router.get("/days/{day}")
async def one_day(day: date, request: Request, user_id: Owner) -> Day:
    entries, goals = await request.app.state.fitness.day(user_id, day)

    def total(name: str) -> float:
        return round(sum(getattr(entry, name) or 0 for entry in entries), 1)

    totals = Totals(
        kcal=sum(entry.kcal for entry in entries),
        protein=total("protein"),
        carbs=total("carbs"),
        fat=total("fat"),
    )
    return Day(date=day, totals=totals, goals=goals, entries=entries)


@router.delete("/food/{item_id}", status_code=204)
async def remove_food(item_id: ItemId, request: Request, user_id: Owner) -> None:
    """Takes back one noted thing. One that is gone already is no error."""
    await request.app.state.fitness.remove("food", user_id, item_id)


@router.get("/jobs")
async def job_cards(request: Request, user_id: Owner) -> list[Card]:
    return [_card(job) for job in await request.app.state.jobs.all(user_id)]


@router.patch("/jobs/{job_id}")
async def move_job(job_id: str, body: Move, request: Request, user_id: Owner) -> Card:
    return _card(await request.app.state.jobs.change(user_id, job_id, JobChange(stage=body.stage)))


# Tasks


class TaskFields(TaskChange):
    """The app's own fields. A misspelt one is refused rather than lost without a word."""

    model_config = ConfigDict(extra="forbid")


@router.get("/tasks")
async def tasks(request: Request, user_id: Owner) -> Everything:
    """Every open task and the recently finished ones, with their sections."""
    return await request.app.state.tasks.everything(user_id)


@router.post("/tasks", status_code=201)
async def add_task(body: TaskFields, request: Request, user_id: Owner) -> Task:
    if not body.title:
        raise HTTPException(422, "Give the task a name")
    return await request.app.state.tasks.add(user_id, body)


@router.patch("/tasks/{task_id}")
async def change_task(task_id: str, body: TaskFields, request: Request, user_id: Owner) -> Task:
    """What is sent is changed: `done` finishes it, `done: false` takes that back."""
    return await request.app.state.tasks.change(user_id, task_id, body)


# Habits


class HabitDone(BaseModel):
    """Whether it was done: today, unless another `date` is sent."""

    model_config = ConfigDict(extra="forbid")

    done: bool = True
    day: date | None = Field(None, alias="date")


class HabitCard(BaseModel):
    id: str
    name: str
    goal: int
    unit: str
    due: bool  # Whether it is meant for the day.
    count: int  # How often it was done on it.
    done: bool
    streak: int  # In days, or in weeks if it is a number of times a week.


class HabitDay(BaseModel):
    date: date
    habits: list[HabitCard]


def _today() -> date:
    return datetime.now(UTC).date()


def _done_on(habit: Habit, day: date) -> bool:
    return habit.marks.get(day, 0) >= habit.goal


def _meant_for(habit: Habit, day: date) -> bool:
    """Whether it is meant for this day."""
    return habit.weekdays is None or day.weekday() in habit.weekdays


def _streak(habit: Habit, day: date) -> int:
    """Days in a row it was done, or weeks if it is a number of times a week.

    A day it is not meant for is skipped. The day itself doesn't end one, as it isn't over yet.
    """
    weekly = habit.per_week is not None
    first = min([habit.started, *habit.marks])
    last = day - timedelta(days=day.weekday()) if weekly else day
    at = first - timedelta(days=first.weekday()) if weekly else first
    streak = 0
    while at <= last:
        if weekly:
            kept = sum(_done_on(habit, at + timedelta(days=n)) for n in range(7)) >= (
                habit.per_week or 0
            )
        else:
            kept = _done_on(habit, at)
        if kept:
            streak += 1
        elif at != last and (weekly or _meant_for(habit, at)):
            streak = 0
        at += timedelta(days=7 if weekly else 1)
    return streak


def _habit_card(habit: Habit, day: date) -> HabitCard:
    count = habit.marks.get(day, 0)
    return HabitCard(
        id=habit.id,
        name=habit.name,
        goal=habit.goal,
        unit=habit.unit,
        due=_meant_for(habit, day),
        count=count,
        done=count >= habit.goal,
        streak=_streak(habit, day),
    )


@router.get("/habits")
async def habits(request: Request, user_id: Owner) -> HabitDay:
    """Each habit as it stands today: whether it is meant for today, done, and the streak."""
    day = _today()
    found = await request.app.state.habits.all(user_id)
    return HabitDay(date=day, habits=[_habit_card(habit, day) for habit in found])


@router.put("/habits/{habit_id}/done")
async def mark_habit(
    habit_id: ItemId, body: HabitDone, request: Request, user_id: Owner
) -> HabitCard:
    """Marks it done, which also reaches the goal of a habit done several times a day."""
    store = request.app.state.habits
    day = body.day or _today()
    found = await store.all(user_id)
    habit = next((one for one in found if one.id == habit_id), None)
    if habit is None:
        raise HTTPException(404, "That habit no longer exists")
    count = max(habit.marks.get(day, 0), habit.goal) if body.done else 0
    await store.mark(user_id, habit_id, {day: count})
    return _habit_card(habit.model_copy(update={"marks": habit.marks | {day: count}}), day)
