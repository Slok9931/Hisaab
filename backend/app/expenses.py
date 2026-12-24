"""Each person's spending and income: entries, categories, budgets and what repeats."""

import csv
import io
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import (
    BigInteger,
    Date,
    DateTime,
    String,
    delete,
    extract,
    func,
    or_,
    select,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.tasks import next_day

MAX_CATEGORIES = 40  # of your own
MAX_RULES = 100
TREND_MONTHS = 12
FOUND = 200
LEARNED_FROM = 400  # recent entries
HABITS = 60
ALL = "all"  # the budget for everything together

Kind = Literal["expense", "income"]
Method = Literal["cash", "upi", "card", "bank"]
Repeat = Literal["weekly", "monthly", "yearly"]
Currency = Literal[
    "INR", "USD", "EUR", "GBP", "AED", "AUD", "BDT", "CAD", "JPY", "LKR", "NPR", "SGD",
]  # fmt: skip
Colour = Literal[
    "blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red",
    "brown", "slate", "olive", "plum", "grey",
]  # fmt: skip
Icon = Literal[
    "food", "groceries", "transport", "home", "bills", "shopping", "health", "fun", "travel",
    "education", "personal", "gift", "other", "salary", "business", "invest", "refund", "pet",
    "baby", "sport", "phone", "coffee", "fuel", "music", "tools", "book", "heart", "star",
]  # fmt: skip


class EntryRow(Base):
    __tablename__ = "expense_entries"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    amount: Mapped[int] = mapped_column(BigInteger)  # in hundredths, such as paise
    category: Mapped[str] = mapped_column(String(32))
    note: Mapped[str] = mapped_column(String(200), default="")
    method: Mapped[str | None] = mapped_column(String(10))
    day: Mapped[date] = mapped_column(Date, index=True)
    rule_id: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class RuleRow(Base):
    """Something that is added by itself, such as rent."""

    __tablename__ = "expense_rules"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    amount: Mapped[int] = mapped_column(BigInteger)
    category: Mapped[str] = mapped_column(String(32))
    note: Mapped[str] = mapped_column(String(200), default="")
    method: Mapped[str | None] = mapped_column(String(10))
    repeat: Mapped[str] = mapped_column(String(10))
    next_day: Mapped[date] = mapped_column(Date)
    month_day: Mapped[int]  # The 31st falls on the 28th in February, then on the 31st again.
    timezone: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CategoryRow(Base):
    __tablename__ = "expense_categories"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    kind: Mapped[str] = mapped_column(String(10))
    name: Mapped[str] = mapped_column(String(40))
    icon: Mapped[str] = mapped_column(String(20))
    colour: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class BudgetRow(Base):
    __tablename__ = "expense_budgets"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    category: Mapped[str] = mapped_column(String(32), primary_key=True)
    amount: Mapped[int] = mapped_column(BigInteger)


class SettingsRow(Base):
    __tablename__ = "expense_settings"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    currency: Mapped[str] = mapped_column(String(3))


class CategoryDetails(BaseModel):
    kind: Kind
    name: str = Field(max_length=40)
    icon: Icon
    colour: Colour

    @field_validator("name")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Give the category a name")
        return value.strip()


class Category(CategoryDetails):
    id: str
    own: bool = False


def _built_in(kind: Kind, *rows: tuple[str, str, str, str]) -> list[Category]:
    return [Category(id=i, kind=kind, name=n, icon=icon, colour=c) for i, n, icon, c in rows]


CATEGORIES = [
    *_built_in(
        "expense",
        ("food", "Food & drinks", "food", "orange"),
        ("groceries", "Groceries", "groceries", "green"),
        ("transport", "Transport", "transport", "blue"),
        ("shopping", "Shopping", "shopping", "magenta"),
        ("bills", "Bills", "bills", "yellow"),
        ("home", "Home & rent", "home", "violet"),
        ("health", "Health", "health", "red"),
        ("fun", "Fun", "fun", "aqua"),
        ("travel", "Travel", "travel", "brown"),
        ("education", "Education", "education", "slate"),
        ("personal", "Personal care", "personal", "olive"),
        ("gifts", "Gifts", "gift", "plum"),
        ("other", "Other", "other", "grey"),
    ),
    *_built_in(
        "income",
        ("salary", "Salary", "salary", "green"),
        ("business", "Business", "business", "blue"),
        ("invest", "Investments", "invest", "yellow"),
        ("refund", "Refund", "refund", "aqua"),
        ("gift-in", "Gift", "gift", "plum"),
        ("other-in", "Other", "other", "grey"),
    ),
]
BUILT_IN = {category.id: category for category in CATEGORIES}
FALLBACK = {"expense": "other", "income": "other-in"}

Amount = Annotated[int, Field(gt=0, le=10**13)]


def _sensible(value: date | None) -> date | None:
    if value and not 2000 <= value.year <= 2200:
        raise ValueError("Choose another date")
    return value


class EntryChange(BaseModel):
    """Only the fields that are sent are changed."""

    kind: Kind = "expense"
    amount: Amount = 1
    category: str = Field("other", max_length=32)
    note: str = Field("", max_length=200)
    method: Method | None = None
    day: date | None = None

    _day = field_validator("day")(_sensible)

    @field_validator("note")
    @classmethod
    def trimmed(cls, value: str) -> str:
        return " ".join(value.split())


class NewEntry(EntryChange):
    amount: Amount
    day: date
    repeat: Repeat | None = None
    timezone: str = Field("UTC", max_length=64)

    @field_validator("timezone")
    @classmethod
    def known(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ValueError, OSError, KeyError):
            raise ValueError("Unknown time zone") from None
        return value


class RuleChange(EntryChange):
    """`day` is when it is added next."""

    repeat: Repeat = "monthly"


class Entry(BaseModel):
    id: str
    kind: Kind
    amount: int
    category: str
    note: str
    method: Method | None
    day: date
    rule_id: str | None
    created_at: datetime


class Rule(BaseModel):
    id: str
    kind: Kind
    amount: int
    category: str
    note: str
    method: Method | None
    repeat: Repeat
    day: date


class DayTotal(BaseModel):
    day: date
    category: str
    amount: int


class MonthTotal(BaseModel):
    month: str
    income: int = 0
    spent: dict[str, int] = {}  # by category


class Habit(BaseModel):
    """Something you have added before, to suggest it again."""

    kind: Kind
    note: str
    category: str
    method: Method | None
    amount: int
    count: int


class Book(BaseModel):
    month: str
    currency: Currency
    categories: list[Category]
    budgets: dict[str, int]
    rules: list[Rule]
    habits: list[Habit]
    entries: list[Entry]
    previous: list[DayTotal]  # last month's spending, to compare with
    trend: list[MonthTotal]


class Budget(BaseModel):
    category: str = Field(max_length=32)
    amount: Amount | None


class Preferences(BaseModel):
    currency: Currency


class Search(BaseModel):
    query: str = Field(min_length=1, max_length=100)


def to_entry(row: EntryRow) -> Entry:
    created = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=UTC)
    values = {name: getattr(row, name) for name in Entry.model_fields}
    return Entry(**values | {"created_at": created})


def to_rule(row: RuleRow) -> Rule:
    values = {name: getattr(row, name) for name in Rule.model_fields if name != "day"}
    return Rule(**values, day=row.next_day)


def months_back(month: date, count: int) -> date:
    year, index = divmod(month.year * 12 + month.month - 1 - count, 12)
    return date(year, index + 1, 1)


class ExpenseStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def _own(self, session: AsyncSession, table: type, user_id: str, row_id: str, what: str):
        row = await session.get(table, row_id, with_for_update=True)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, f"That {what} no longer exists")
        return row

    async def _categories(self, session: AsyncSession, user_id: str) -> list[Category]:
        rows = await session.scalars(
            select(CategoryRow)
            .where(CategoryRow.user_id == user_id)
            .order_by(CategoryRow.created_at)
        )
        own = [
            Category(id=r.id, kind=r.kind, name=r.name, icon=r.icon, colour=r.colour, own=True)
            for r in rows
        ]
        return [*CATEGORIES, *own]

    async def _check_category(
        self, session: AsyncSession, user_id: str, category: str, kind: str
    ) -> None:
        known = BUILT_IN.get(category)
        if known is None:
            known = await session.get(CategoryRow, category)
            if known and known.user_id != user_id:
                known = None
        if known is None or known.kind != kind:
            raise HTTPException(422, "Choose another category")

    # Reading

    async def book(self, user_id: str, month: date) -> Book:
        await self._add_repeating(user_id)
        mine = EntryRow.user_id == user_id
        after, before = months_back(month, -1), months_back(month, 1)
        spent = EntryRow.kind == "expense"
        year, number = extract("year", EntryRow.day), extract("month", EntryRow.day)
        async with self._session() as session:
            preferences = await session.get(SettingsRow, user_id)
            categories = await self._categories(session, user_id)
            budgets = await session.scalars(select(BudgetRow).where(BudgetRow.user_id == user_id))
            rules = await session.scalars(
                select(RuleRow).where(RuleRow.user_id == user_id).order_by(RuleRow.next_day)
            )
            entries = await session.scalars(
                select(EntryRow)
                .where(mine, EntryRow.day >= month, EntryRow.day < after)
                .order_by(EntryRow.day.desc(), EntryRow.created_at.desc())
            )
            previous = await session.execute(
                select(EntryRow.day, EntryRow.category, func.sum(EntryRow.amount))
                .where(mine, spent, EntryRow.day >= before, EntryRow.day < month)
                .group_by(EntryRow.day, EntryRow.category)
                .order_by(EntryRow.day)
            )
            totals = await session.execute(
                select(year, number, EntryRow.kind, EntryRow.category, func.sum(EntryRow.amount))
                .where(mine, EntryRow.day >= months_back(month, TREND_MONTHS - 1))
                .where(EntryRow.day < after)
                .group_by(year, number, EntryRow.kind, EntryRow.category)
            )
            starts = [months_back(month, n) for n in reversed(range(TREND_MONTHS))]
            trend = {f"{s:%Y-%m}": MonthTotal(month=f"{s:%Y-%m}") for s in starts}
            for y, m, kind, category, amount in totals:
                total = trend[f"{int(y)}-{int(m):02}"]
                if kind == "income":
                    total.income += int(amount)
                else:
                    total.spent[category] = int(amount)
            return Book(
                month=f"{month:%Y-%m}",
                currency=preferences.currency if preferences else "INR",
                categories=categories,
                budgets={row.category: row.amount for row in budgets},
                rules=[to_rule(row) for row in rules],
                habits=await self._habits(session, user_id),
                entries=[to_entry(row) for row in entries],
                previous=[DayTotal(day=d, category=c, amount=int(a)) for d, c, a in previous],
                trend=list(trend.values()),
            )

    async def _habits(self, session: AsyncSession, user_id: str) -> list[Habit]:
        """Most used first. Details are from the latest time."""
        rows = await session.scalars(
            select(EntryRow)
            .where(EntryRow.user_id == user_id, EntryRow.note != "", EntryRow.rule_id.is_(None))
            .order_by(EntryRow.created_at.desc())
            .limit(LEARNED_FROM)
        )
        habits: dict[tuple[str, str], Habit] = {}
        for row in rows:
            habit = habits.get((row.kind, row.note.lower()))
            if habit:
                habit.count += 1
                continue
            habits[row.kind, row.note.lower()] = Habit(
                kind=row.kind, note=row.note, category=row.category, method=row.method,
                amount=row.amount, count=1,
            )  # fmt: skip
        return sorted(habits.values(), key=lambda h: -h.count)[:HABITS]

    async def search(self, user_id: str, query: str) -> list[Entry]:
        """By note, category or exact amount. Newest first."""
        words = query.strip().lower()
        async with self._session() as session:
            categories = await self._categories(session, user_id)
            wanted = [
                func.lower(EntryRow.note).contains(words, autoescape=True),
                EntryRow.category.in_([c.id for c in categories if words in c.name.lower()]),
            ]
            try:
                wanted.append(EntryRow.amount == round(float(words.replace(",", "")) * 100))
            except (ValueError, OverflowError):
                pass
            rows = await session.scalars(
                select(EntryRow)
                .where(EntryRow.user_id == user_id, or_(*wanted))
                .order_by(EntryRow.day.desc(), EntryRow.created_at.desc())
                .limit(FOUND)
            )
            return [to_entry(row) for row in rows]

    async def export(self, user_id: str) -> str:
        """Everything as a spreadsheet file."""

        def safe(text: str) -> str:
            # Spreadsheets would run a text that starts like this as a formula.
            return f"'{text}" if text.startswith(("=", "+", "-", "@", "\t")) else text

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["Date", "Type", "Category", "Note", "Amount", "Paid with"])
        async with self._session() as session:
            names = {c.id: c.name for c in await self._categories(session, user_id)}
            rows = await session.scalars(
                select(EntryRow)
                .where(EntryRow.user_id == user_id)
                .order_by(EntryRow.day, EntryRow.created_at)
            )
            for row in rows:
                amount = f"{row.amount // 100}.{row.amount % 100:02}"
                name = safe(names.get(row.category, "Other"))
                writer.writerow(
                    [row.day, row.kind.title(), name, safe(row.note), amount, row.method or ""]
                )
        return output.getvalue()

    # Entries

    async def add(self, user_id: str, new: NewEntry) -> Entry:
        async with self._session.begin() as session:
            await self._check_category(session, user_id, new.category, new.kind)
            details = new.model_dump(exclude={"repeat", "timezone"})
            row = EntryRow(
                id=uuid.uuid4().hex, user_id=user_id, created_at=datetime.now(UTC), **details
            )
            if new.repeat:
                await self._add_rule(session, row, new)
            session.add(row)
            return to_entry(row)

    async def _add_rule(self, session: AsyncSession, row: EntryRow, new: NewEntry) -> None:
        count = select(func.count()).where(RuleRow.user_id == row.user_id)
        if (await session.scalar(count) or 0) >= MAX_RULES:
            raise HTTPException(400, f"Up to {MAX_RULES} things can repeat")
        # From now on, even if this one was long ago.
        today = datetime.now(ZoneInfo(new.timezone)).date()
        following = next_day(new.day, new.repeat, None, new.day.day)
        while following <= today:
            following = next_day(following, new.repeat, None, new.day.day)
        rule = RuleRow(
            id=uuid.uuid4().hex,
            user_id=row.user_id,
            kind=row.kind,
            amount=row.amount,
            category=row.category,
            note=row.note,
            method=row.method,
            repeat=new.repeat,
            next_day=following,
            month_day=new.day.day,
            timezone=new.timezone,
            created_at=row.created_at,
        )
        session.add(rule)
        row.rule_id = rule.id

    async def change(self, user_id: str, entry_id: str, change: EntryChange) -> Entry:
        async with self._session.begin() as session:
            row = await self._own(session, EntryRow, user_id, entry_id, "entry")
            values = change.model_dump(exclude_unset=True)
            if values.get("day", row.day) is None:
                raise HTTPException(422, "Choose a day")
            for name, value in values.items():
                setattr(row, name, value)
            await self._check_category(session, user_id, row.category, row.kind)
            return to_entry(row)

    async def remove(self, user_id: str, entry_id: str) -> None:
        async with self._session.begin() as session:
            await session.delete(await self._own(session, EntryRow, user_id, entry_id, "entry"))

    # What repeats

    async def _add_repeating(self, user_id: str) -> None:
        """Adds what has become due since you were last here, each on its own day."""

        def due(rule: RuleRow) -> bool:
            return rule.next_day <= datetime.now(ZoneInfo(rule.timezone)).date()

        soon = datetime.now(UTC).date() + timedelta(days=1)  # Somewhere it may be tomorrow.
        query = select(RuleRow).where(RuleRow.user_id == user_id, RuleRow.next_day <= soon)
        async with self._session() as session:
            waiting = [rule.id for rule in await session.scalars(query) if due(rule)]
        for rule_id in waiting:
            async with self._session.begin() as session:
                # Locked and read again, as another page may have done it meanwhile.
                rule = await session.get(RuleRow, rule_id, with_for_update=True)
                while rule and due(rule):
                    session.add(
                        EntryRow(
                            id=uuid.uuid4().hex,
                            user_id=user_id,
                            kind=rule.kind,
                            amount=rule.amount,
                            category=rule.category,
                            note=rule.note,
                            method=rule.method,
                            day=rule.next_day,
                            rule_id=rule.id,
                            created_at=datetime.now(UTC),
                        )
                    )
                    rule.next_day = next_day(rule.next_day, rule.repeat, None, rule.month_day)

    async def change_rule(self, user_id: str, rule_id: str, change: RuleChange) -> Rule:
        async with self._session.begin() as session:
            row = await self._own(session, RuleRow, user_id, rule_id, "repeating entry")
            values = change.model_dump(exclude_unset=True)
            if day := values.pop("day", None):
                if day < datetime.now(ZoneInfo(row.timezone)).date():
                    raise HTTPException(422, "Choose today or a later day")
                if day != row.next_day:
                    row.next_day, row.month_day = day, day.day
            for name, value in values.items():
                setattr(row, name, value)
            await self._check_category(session, user_id, row.category, row.kind)
            return to_rule(row)

    async def remove_rule(self, user_id: str, rule_id: str) -> None:
        """What it has added is kept."""
        async with self._session.begin() as session:
            row = await self._own(session, RuleRow, user_id, rule_id, "repeating entry")
            await session.execute(
                update(EntryRow)
                .where(EntryRow.user_id == user_id, EntryRow.rule_id == rule_id)
                .values(rule_id=None)
            )
            await session.delete(row)

    # Categories, budgets and currency

    async def add_category(self, user_id: str, details: CategoryDetails) -> Category:
        async with self._session.begin() as session:
            count = select(func.count()).where(CategoryRow.user_id == user_id)
            if (await session.scalar(count) or 0) >= MAX_CATEGORIES:
                raise HTTPException(400, f"You can add up to {MAX_CATEGORIES} categories")
            row = CategoryRow(
                id=uuid.uuid4().hex,
                user_id=user_id,
                created_at=datetime.now(UTC),
                **details.model_dump(),
            )
            session.add(row)
            return Category(id=row.id, own=True, **details.model_dump())

    async def change_category(
        self, user_id: str, category_id: str, details: CategoryDetails
    ) -> Category:
        async with self._session.begin() as session:
            row = await self._own(session, CategoryRow, user_id, category_id, "category")
            row.name, row.icon, row.colour = details.name, details.icon, details.colour
            return Category(
                id=row.id, own=True, kind=row.kind, name=row.name, icon=row.icon, colour=row.colour
            )

    async def remove_category(self, user_id: str, category_id: str) -> None:
        """What was in it moves to Other."""
        async with self._session.begin() as session:
            row = await self._own(session, CategoryRow, user_id, category_id, "category")
            for table in (EntryRow, RuleRow):
                await session.execute(
                    update(table)
                    .where(table.user_id == user_id, table.category == category_id)
                    .values(category=FALLBACK[row.kind])
                )
            await session.execute(
                delete(BudgetRow).where(
                    BudgetRow.user_id == user_id, BudgetRow.category == category_id
                )
            )
            await session.delete(row)

    async def set_budget(self, user_id: str, budget: Budget) -> None:
        async with self._session.begin() as session:
            if budget.category != ALL:
                await self._check_category(session, user_id, budget.category, "expense")
            row = await session.get(BudgetRow, (user_id, budget.category), with_for_update=True)
            if budget.amount is None:
                if row:
                    await session.delete(row)
            elif row:
                row.amount = budget.amount
            else:
                session.add(
                    BudgetRow(user_id=user_id, category=budget.category, amount=budget.amount)
                )

    async def set_preferences(self, user_id: str, preferences: Preferences) -> None:
        async with self._session.begin() as session:
            row = await session.get(SettingsRow, user_id)
            if row:
                row.currency = preferences.currency
            else:
                session.add(SettingsRow(user_id=user_id, currency=preferences.currency))


router = APIRouter(prefix="/api/expenses", tags=["expenses"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_expenses(request: Request) -> ExpenseStore:
    return request.app.state.expenses


Me = Annotated[User, Depends(current_user)]
Store = Annotated[ExpenseStore, Depends(get_expenses)]


@router.get("/months/{month}")
async def book(
    month: Annotated[str, Path(pattern=r"^2[01]\d\d-(0[1-9]|1[0-2])$")], user: Me, store: Store
) -> Book:
    return await store.book(user.id, date.fromisoformat(f"{month}-01"))


@router.post("/search", dependencies=changes)
async def search(body: Search, user: Me, store: Store) -> list[Entry]:
    return await store.search(user.id, body.query)


@router.get("/export")
async def export(user: Me, store: Store) -> Response:
    # The mark at the start makes Excel read it as UTF-8.
    return Response(
        ("\ufeff" + await store.export(user.id)).encode(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="hisaab-expenses.csv"',
            "Cache-Control": "no-store",
        },
    )


@router.post("/entries", status_code=201, dependencies=changes)
async def add(body: NewEntry, user: Me, store: Store) -> Entry:
    return await store.add(user.id, body)


@router.patch("/entries/{entry_id}", dependencies=changes)
async def change(entry_id: str, body: EntryChange, user: Me, store: Store) -> Entry:
    return await store.change(user.id, entry_id, body)


@router.delete("/entries/{entry_id}", status_code=204, dependencies=changes)
async def remove(entry_id: str, user: Me, store: Store) -> None:
    await store.remove(user.id, entry_id)


@router.patch("/rules/{rule_id}", dependencies=changes)
async def change_rule(rule_id: str, body: RuleChange, user: Me, store: Store) -> Rule:
    return await store.change_rule(user.id, rule_id, body)


@router.delete("/rules/{rule_id}", status_code=204, dependencies=changes)
async def remove_rule(rule_id: str, user: Me, store: Store) -> None:
    await store.remove_rule(user.id, rule_id)


@router.post("/categories", status_code=201, dependencies=changes)
async def add_category(body: CategoryDetails, user: Me, store: Store) -> Category:
    return await store.add_category(user.id, body)


@router.put("/categories/{category_id}", dependencies=changes)
async def change_category(
    category_id: str, body: CategoryDetails, user: Me, store: Store
) -> Category:
    return await store.change_category(user.id, category_id, body)


@router.delete("/categories/{category_id}", status_code=204, dependencies=changes)
async def remove_category(category_id: str, user: Me, store: Store) -> None:
    await store.remove_category(user.id, category_id)


@router.put("/budgets", status_code=204, dependencies=changes)
async def set_budget(body: Budget, user: Me, store: Store) -> None:
    await store.set_budget(user.id, body)


@router.put("/preferences", status_code=204, dependencies=changes)
async def set_preferences(body: Preferences, user: Me, store: Store) -> None:
    await store.set_preferences(user.id, body)
