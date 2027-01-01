"""Fitness: workouts with their sets, what you eat, and your body weight.

The web app chooses the ids. Saving the same thing twice is then harmless, which matters in a gym
with a bad connection.
"""

import re
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import JSON, Date, DateTime, Float, String, Text, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.habits import HabitRow, MarkRow

SHOWN_WORKOUTS = timedelta(days=2 * 366)  # Also body weight
SHOWN_FOOD = timedelta(days=120)
# The habit that a workout ticks. The page has the same rule in `gymHabit`.
GYM = re.compile(r"\b(gym|work ?-?outs?)\b", re.IGNORECASE)
MAX_ROUTINES = 30
MAX_A_DAY = {"workouts": 10, "food": 60}


class WorkoutRow(Base):
    __tablename__ = "fitness_workouts"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    day: Mapped[date] = mapped_column(Date)
    name: Mapped[str] = mapped_column(String(80))
    note: Mapped[str] = mapped_column(Text)
    exercises: Mapped[list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # The habit this ticked on its day. Empty if that was ticked already, None if there was none.
    ticked: Mapped[str | None] = mapped_column(String(32))


class RoutineRow(Base):
    """Exercises that are done together, to start a workout from."""

    __tablename__ = "fitness_routines"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    name: Mapped[str] = mapped_column(String(80))
    exercises: Mapped[list] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class FoodRow(Base):
    """Something eaten. The numbers are for all of it, not for one."""

    __tablename__ = "fitness_food"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    day: Mapped[date] = mapped_column(Date)
    meal: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(80))
    quantity: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(20))
    kcal: Mapped[int]
    protein: Mapped[float | None] = mapped_column(Float)
    carbs: Mapped[float | None] = mapped_column(Float)
    fat: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class WeightRow(Base):
    __tablename__ = "fitness_weights"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    kg: Mapped[float] = mapped_column(Float)


class GoalsRow(Base):
    """For a day."""

    __tablename__ = "fitness_goals"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    kcal: Mapped[int | None]
    protein: Mapped[int | None]


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Grams = Annotated[float, Field(ge=0, le=2000)]
ExerciseKind = Literal["reps", "time"]


class Set(BaseModel):
    """Not done yet without `reps` or `seconds`. Without `weight`, it is with your own."""

    weight: float | None = Field(None, ge=0, le=1000)
    reps: int | None = Field(None, ge=1, le=1000)
    seconds: int | None = Field(None, ge=1, le=86_400)
    km: float | None = Field(None, ge=0, le=500)


class Exercise(BaseModel):
    name: Name
    kind: ExerciseKind = "reps"
    sets: list[Set] = Field(max_length=40)


class Planned(BaseModel):
    name: Name
    kind: ExerciseKind = "reps"
    sets: int = Field(3, ge=1, le=20)


class WorkoutFields(BaseModel):
    day: date
    name: Name
    note: str = Field("", max_length=2000)
    exercises: list[Exercise] = Field(max_length=40)


class RoutineFields(BaseModel):
    name: Name
    exercises: list[Planned] = Field(min_length=1, max_length=40)


class FoodFields(BaseModel):
    day: date
    meal: Literal["breakfast", "lunch", "snack", "dinner"]
    name: Name
    quantity: float = Field(1, gt=0, le=10_000)
    unit: str = Field("", max_length=20)
    kcal: int = Field(ge=0, le=20_000)
    protein: Grams | None = None
    carbs: Grams | None = None
    fat: Grams | None = None


class Workout(WorkoutFields):
    id: str


class Routine(RoutineFields):
    id: str


class Food(FoodFields):
    id: str


class Goals(BaseModel):
    kcal: int | None = Field(None, ge=1000, le=10_000)
    protein: int | None = Field(None, ge=1, le=500)


class Weight(BaseModel):
    kg: float | None = Field(ge=20, le=500)  # None takes it back.


class Fitness(BaseModel):
    workouts: list[Workout]
    routines: list[Routine]
    food: list[Food]
    weights: dict[date, float]
    goals: Goals


ROWS = {"workouts": WorkoutRow, "routines": RoutineRow, "food": FoodRow}


def _check_day(day: date, shown: timedelta) -> None:
    today = datetime.now(UTC).date()
    if day > today + timedelta(days=1):  # Some time zones are a day ahead.
        raise HTTPException(422, "Choose a day that has come already")
    if day < today - shown:
        raise HTTPException(422, "Choose a later day")


def _is_real(row: WorkoutRow) -> bool:
    return any(s.get("reps") or s.get("seconds") for e in row.exercises for s in e["sets"])


class FitnessStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def all(self, user_id: str) -> Fitness:
        today = datetime.now(UTC).date()

        def rows(kind, since: timedelta):
            query = select(kind).where(kind.user_id == user_id, kind.day >= today - since)
            return query.order_by(kind.day.desc(), kind.created_at.desc())

        async with self._session() as session:
            workouts = (await session.scalars(rows(WorkoutRow, SHOWN_WORKOUTS))).all()
            food = (await session.scalars(rows(FoodRow, SHOWN_FOOD))).all()
            routines = await session.scalars(
                select(RoutineRow)
                .where(RoutineRow.user_id == user_id)
                .order_by(RoutineRow.created_at)
            )
            weights = await session.scalars(
                select(WeightRow)
                .where(WeightRow.user_id == user_id, WeightRow.day >= today - SHOWN_WORKOUTS)
                .order_by(WeightRow.day)
            )
            goals = await session.get(GoalsRow, user_id)
            return Fitness(
                workouts=[Workout.model_validate(r, from_attributes=True) for r in workouts],
                routines=[Routine.model_validate(r, from_attributes=True) for r in routines],
                food=[Food.model_validate(r, from_attributes=True) for r in food],
                weights={w.day: w.kg for w in weights},
                goals=Goals.model_validate(goals, from_attributes=True) if goals else Goals(),
            )

    async def day(self, user_id: str, day: date) -> tuple[list[Food], Goals]:
        """What was eaten on a day, in the order it was noted, and the goals."""
        query = select(FoodRow).where(FoodRow.user_id == user_id, FoodRow.day == day)
        async with self._session() as session:
            rows = await session.scalars(query.order_by(FoodRow.created_at))
            food = [Food.model_validate(r, from_attributes=True) for r in rows]
            goals = await session.get(GoalsRow, user_id)
            found = Goals.model_validate(goals, from_attributes=True) if goals else Goals()
            return food, found

    async def _find(self, session: AsyncSession, kind: str, user_id: str, item_id: str):
        row = await session.get(ROWS[kind], item_id, with_for_update=True)
        if row is not None and row.user_id != user_id:
            raise HTTPException(404, "That no longer exists")
        return row

    async def put(self, kind: str, user_id: str, item_id: str, fields: BaseModel) -> None:
        """Adds it, or replaces what it was."""
        table = ROWS[kind]
        async with self._session.begin() as session:
            row = await self._find(session, kind, user_id, item_id)
            if row is None:
                count = select(func.count()).where(table.user_id == user_id)
                most = MAX_ROUTINES
                if kind in MAX_A_DAY:
                    most = MAX_A_DAY[kind]
                    count = count.where(table.day == fields.day)
                if (await session.scalar(count) or 0) >= most:
                    of = "a day" if kind in MAX_A_DAY else "in all"
                    raise HTTPException(400, f"You can have up to {most} {of}")
                row = table(id=item_id, user_id=user_id, created_at=datetime.now(UTC))
                session.add(row)
            if kind == "workouts" and row.day not in (None, fields.day):
                await self._untick(session, row)
            for name, value in fields.model_dump().items():
                setattr(row, name, value)
            if kind == "workouts":
                await (self._tick if _is_real(row) else self._untick)(session, row)

    async def _tick(self, session: AsyncSession, row: WorkoutRow) -> None:
        """Marks the gym habit as done, once: you may have taken it back since."""
        if row.ticked is not None:
            return
        habits = await session.scalars(
            select(HabitRow)
            .where(HabitRow.user_id == row.user_id)
            .order_by(HabitRow.created_at)
            .with_for_update()
        )
        habit = next((h for h in habits if GYM.search(h.name)), None)
        if habit is None:
            return
        mark = await session.get(MarkRow, (habit.id, row.day))
        if mark is not None and mark.count >= habit.goal:
            row.ticked = ""
            return
        if mark is None:
            mark = MarkRow(habit_id=habit.id, day=row.day, user_id=row.user_id)
            session.add(mark)
        mark.count = habit.goal
        row.ticked = habit.id

    async def _untick(self, session: AsyncSession, row: WorkoutRow) -> None:
        """Takes back what this workout ticked, unless there was another one that day."""
        habit_id, row.ticked = row.ticked, None
        if not habit_id:
            return
        others = await session.scalars(
            select(WorkoutRow).where(
                WorkoutRow.user_id == row.user_id,
                WorkoutRow.day == row.day,
                WorkoutRow.id != row.id,
            )
        )
        other = next((o for o in others if _is_real(o)), None)
        if other is not None:
            other.ticked = habit_id
        elif mark := await session.get(MarkRow, (habit_id, row.day)):
            await session.delete(mark)

    async def remove(self, kind: str, user_id: str, item_id: str) -> None:
        async with self._session.begin() as session:
            row = await self._find(session, kind, user_id, item_id)
            if row is not None:
                if kind == "workouts":
                    await self._untick(session, row)
                await session.delete(row)

    async def weigh(self, user_id: str, day: date, kg: float | None) -> None:
        async with self._session.begin() as session:
            row = await session.get(WeightRow, (user_id, day), with_for_update=True)
            if kg is None:
                if row is not None:
                    await session.delete(row)
            elif row is None:
                session.add(WeightRow(user_id=user_id, day=day, kg=kg))
            else:
                row.kg = kg

    async def set_goals(self, user_id: str, goals: Goals) -> None:
        async with self._session.begin() as session:
            await session.merge(GoalsRow(user_id=user_id, **goals.model_dump()))


router = APIRouter(prefix="/api/fitness", tags=["fitness"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_fitness(request: Request) -> FitnessStore:
    return request.app.state.fitness


Me = Annotated[User, Depends(current_user)]
Store = Annotated[FitnessStore, Depends(get_fitness)]
Id = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]


@router.get("")
async def everything(user: Me, store: Store) -> Fitness:
    return await store.all(user.id)


@router.put("/workouts/{item_id}", status_code=204, dependencies=changes)
async def put_workout(item_id: Id, body: WorkoutFields, user: Me, store: Store) -> None:
    _check_day(body.day, SHOWN_WORKOUTS)
    await store.put("workouts", user.id, item_id, body)


@router.put("/routines/{item_id}", status_code=204, dependencies=changes)
async def put_routine(item_id: Id, body: RoutineFields, user: Me, store: Store) -> None:
    await store.put("routines", user.id, item_id, body)


@router.put("/food/{item_id}", status_code=204, dependencies=changes)
async def put_food(item_id: Id, body: FoodFields, user: Me, store: Store) -> None:
    _check_day(body.day, SHOWN_FOOD)
    await store.put("food", user.id, item_id, body)


@router.put("/weights/{day}", status_code=204, dependencies=changes)
async def weigh(day: date, body: Weight, user: Me, store: Store) -> None:
    _check_day(day, SHOWN_WORKOUTS)
    await store.weigh(user.id, day, body.kg)


@router.put("/goals", status_code=204, dependencies=changes)
async def set_goals(body: Goals, user: Me, store: Store) -> None:
    await store.set_goals(user.id, body)


@router.delete("/{kind}/{item_id}", status_code=204, dependencies=changes)
async def remove(
    kind: Literal["workouts", "routines", "food"], item_id: Id, user: Me, store: Store
) -> None:
    await store.remove(kind, user.id, item_id)
