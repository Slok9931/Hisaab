"""Each person's job applications: how far each one is, what comes next, and what happened."""

import asyncio
import csv
import io
import logging
import re
import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Literal
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import AfterValidator, BaseModel, Field, field_validator
from sqlalchemy import JSON, Boolean, Date, DateTime, String, Text, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.push import Pusher

logger = logging.getLogger(__name__)

MAX_JOBS = 1000
MAX_MOMENTS = 200
REMIND_EVERY_SECONDS = 20
RETRY_FOR = timedelta(minutes=10)
TOO_LATE = timedelta(days=1)  # After a long outage, old reminders would only be noise.
SECOND_THOUGHTS = timedelta(minutes=10)  # Going back a stage in this time leaves no trace.

Stage = Literal["saved", "applied", "test", "interview", "offer", "rejected", "withdrawn"]
Event = Literal["test", "assignment", "interview", "talk", "other"]
Reminder = Literal["deadline", "test", "interview", "follow_up", "other"]
Result = Literal["cleared", "waiting", "failed"]

CLOSED = ("rejected", "withdrawn")
STAGE_NAMES = {
    "saved": "Saved",
    "applied": "Applied",
    "test": "Assessment",
    "interview": "Interview",
    "offer": "Offer",
    "rejected": "Rejected",
    "withdrawn": "Withdrawn",
}
EVENT_NAMES = {
    "test": "Online test",
    "assignment": "Assignment",
    "interview": "Interview",
    "talk": "Talk",
    "other": "Event",
}


class JobRow(Base):
    __tablename__ = "job_applications"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    company: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(160), default="")
    website: Mapped[str] = mapped_column(Text, default="")
    job_url: Mapped[str] = mapped_column(Text, default="")
    stage: Mapped[str] = mapped_column(String(12), default="saved")
    starred: Mapped[bool] = mapped_column(Boolean, default=False)
    kind: Mapped[str | None] = mapped_column(String(12))
    source: Mapped[str | None] = mapped_column(String(12))
    portal: Mapped[str | None] = mapped_column(String(80))  # not set on older ones
    place: Mapped[str | None] = mapped_column(String(12))
    location: Mapped[str] = mapped_column(String(120), default="")
    pay: Mapped[str] = mapped_column(String(80), default="")
    resume: Mapped[str] = mapped_column(String(120), default="")
    contacts: Mapped[list] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(Text, default="")
    timeline: Mapped[list] = mapped_column(JSON, default=list)
    # Dates and times are as on the person's own clock, in `timezone`.
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    applied_on: Mapped[date | None] = mapped_column(Date)
    deadline: Mapped[date | None] = mapped_column(Date)
    event_kind: Mapped[str | None] = mapped_column(String(12))
    event_date: Mapped[date | None] = mapped_column(Date)
    event_time: Mapped[str | None] = mapped_column(String(5))
    remind_kind: Mapped[str | None] = mapped_column(String(12))
    remind_local: Mapped[str | None] = mapped_column(String(16))
    remind_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    reminded: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


def _sensible(value: date | None) -> date | None:
    if value and not 2000 <= value.year <= 2200:
        raise ValueError("Choose another date")
    return value


def _link(value: str) -> str:
    """Only web addresses, as these become links that are opened."""
    value = value.strip()
    if not value:
        return ""
    if not re.match(r"[a-z][a-z0-9+.-]*:(?!\d)", value, re.IGNORECASE):
        value = f"https://{value}"
    try:
        url = urlsplit(value)
        good = url.scheme in ("http", "https") and "." in (url.hostname or "")
    except ValueError:
        good = False
    if not good or re.search(r"\s", value):
        raise ValueError("That isn't a web address")
    return value


Text120 = Annotated[str, Field(max_length=120), AfterValidator(str.strip)]
Day = Annotated[date, AfterValidator(_sensible)]
Link = Annotated[str, Field(max_length=2000), AfterValidator(_link)]


class Contact(BaseModel):
    name: Text120
    reach: Annotated[str, Field(max_length=200), AfterValidator(str.strip)] = ""


class Moment(BaseModel):
    """Something in the timeline: a stage it reached, how an event went, or your own words."""

    id: str
    type: Literal["stage", "event", "note"]
    day: date
    at: datetime
    text: str = ""
    stage: Stage | None = None
    before: Stage | None = None
    event: Event | None = None
    result: Result | None = None


class JobChange(BaseModel):
    """Only the fields that are sent are changed."""

    company: Text120 = ""
    role: Annotated[str, Field(max_length=160), AfterValidator(str.strip)] = ""
    website: Link = ""
    job_url: Link = ""
    stage: Stage = "saved"
    starred: bool = False
    kind: Literal["full_time", "internship", "contract"] | None = None
    source: Literal["campus", "off_campus", "referral"] | None = None
    portal: Annotated[str, Field(max_length=80), AfterValidator(str.strip)] = ""
    place: Literal["office", "hybrid", "remote"] | None = None
    location: Text120 = ""
    pay: Annotated[str, Field(max_length=80), AfterValidator(str.strip)] = ""
    resume: Text120 = ""
    contacts: list[Contact] = Field([], max_length=20)
    notes: str = Field("", max_length=10_000)
    timezone: str = Field("UTC", max_length=64)
    applied_on: Day | None = None
    deadline: Day | None = None
    event_kind: Event | None = None
    event_date: Day | None = None
    event_time: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    remind_kind: Reminder | None = None
    remind_local: str | None = None

    @field_validator("company")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value:
            raise ValueError("Which company is it?")
        return value

    @field_validator("timezone")
    @classmethod
    def known(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ValueError, OSError, KeyError):
            raise ValueError("Unknown time zone") from None
        return value

    @field_validator("remind_local")
    @classmethod
    def local_time(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d", value):
            raise ValueError("Choose a day and a time for the reminder")
        _sensible(datetime.fromisoformat(value).date())
        return value


class Job(BaseModel):
    id: str
    company: str
    role: str
    website: str
    job_url: str
    stage: Stage
    starred: bool
    kind: str | None
    source: str | None
    portal: str
    place: str | None
    location: str
    pay: str
    resume: str
    contacts: list[Contact]
    notes: str
    timeline: list[Moment]
    applied_on: date | None
    deadline: date | None
    event_kind: Event | None
    event_date: date | None
    event_time: str | None
    remind_kind: Reminder | None
    remind_local: str | None
    created_at: datetime


class Note(BaseModel):
    text: str = Field(max_length=2000)
    day: Day

    @field_validator("text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Write what happened")
        return value.strip()


class MomentChange(BaseModel):
    text: str | None = Field(None, max_length=2000)
    day: Day | None = None


class Outcome(BaseModel):
    result: Result
    text: str = Field("", max_length=2000)


def _utc(value: datetime | None) -> datetime | None:
    """SQLite forgets the time zone."""
    return value.replace(tzinfo=UTC) if value and value.tzinfo is None else value


def to_job(row: JobRow) -> Job:
    values = {name: getattr(row, name) for name in Job.model_fields}
    return Job(**values | {"created_at": _utc(row.created_at), "portal": row.portal or ""})


def _today(row: JobRow) -> date:
    return datetime.now(ZoneInfo(row.timezone)).date()


def _log(row: JobRow, type: str, day: date, **details) -> None:
    moment = Moment(
        id=uuid.uuid4().hex, type=type, day=day, at=datetime.now(UTC), **details
    ).model_dump(mode="json")
    # A new list, as a change inside the old one would not be saved. The oldest make room.
    row.timeline = [*(row.timeline or []), moment][-MAX_MOMENTS:]


class JobStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def all(self, user_id: str) -> list[Job]:
        async with self._session() as session:
            rows = await session.scalars(
                select(JobRow).where(JobRow.user_id == user_id).order_by(JobRow.created_at)
            )
            return [to_job(row) for row in rows]

    async def _job(self, session: AsyncSession, user_id: str, job_id: str) -> JobRow:
        row = await session.get(JobRow, job_id, with_for_update=True)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That application no longer exists")
        return row

    async def add(self, user_id: str, change: JobChange) -> Job:
        async with self._session.begin() as session:
            count = select(func.count()).where(JobRow.user_id == user_id)
            if (await session.scalar(count) or 0) >= MAX_JOBS:
                raise HTTPException(400, f"You can have up to {MAX_JOBS} applications")
            empty = JobChange.model_construct().model_dump(exclude={"stage"})
            row = JobRow(
                id=uuid.uuid4().hex,
                user_id=user_id,
                stage=None,
                timeline=[],
                reminded=False,
                created_at=datetime.now(UTC),
                **empty,
            )
            if change.applied_on and change.stage not in ("saved", "applied"):
                _log(row, "stage", change.applied_on, stage="applied")
            # Said outright, so that it starts the timeline even when it wasn't sent.
            self._apply(row, change.model_copy(update={"stage": change.stage}))
            session.add(row)
            return to_job(row)

    async def change(self, user_id: str, job_id: str, change: JobChange) -> Job:
        async with self._session.begin() as session:
            row = await self._job(session, user_id, job_id)
            self._apply(row, change)
            return to_job(row)

    def _apply(self, row: JobRow, change: JobChange) -> None:
        values = change.model_dump(exclude_unset=True)
        stage = values.pop("stage", row.stage)
        applied_before = row.applied_on
        for name, value in values.items():
            setattr(row, name, value)
        if row.event_date is None:
            row.event_time = None
        if row.remind_local is None:
            row.remind_kind = None
        self._schedule(row)
        if stage != row.stage:
            self._move(row, stage)
        if row.applied_on and row.applied_on != applied_before:
            day = row.applied_on.isoformat()
            row.timeline = [
                moment | {"day": day} if moment.get("stage") == "applied" else moment
                for moment in row.timeline
            ]

    def _move(self, row: JobRow, stage: str) -> None:
        """Puts it in another stage, and says so in the timeline."""
        before, row.stage = row.stage, stage
        last = row.timeline[-1] if row.timeline else None
        if last and last["type"] == "stage" and last["before"] == stage:
            if datetime.now(UTC) - datetime.fromisoformat(last["at"]) < SECOND_THOUGHTS:
                row.timeline = row.timeline[:-1]
                return
        if stage == "applied" and row.applied_on is None:
            row.applied_on = _today(row)
        day = row.applied_on if stage == "applied" else _today(row)
        _log(row, "stage", day, stage=stage, before=before)

    def _schedule(self, row: JobRow) -> None:
        """Works out the moment of the reminder from the person's own clock."""
        moment = None
        if row.remind_local:
            local = datetime.fromisoformat(row.remind_local).replace(tzinfo=ZoneInfo(row.timezone))
            moment = local.astimezone(UTC)
        if moment != _utc(row.remind_at):
            row.remind_at = moment
            # One set for the past is never sent.
            row.reminded = moment is not None and moment < datetime.now(UTC) - timedelta(minutes=1)

    async def remove(self, user_id: str, job_id: str) -> None:
        async with self._session.begin() as session:
            await session.delete(await self._job(session, user_id, job_id))

    # The timeline

    async def finish_event(self, user_id: str, job_id: str, outcome: Outcome) -> Job:
        """Moves the event into the timeline. Not clearing it ends the application."""
        async with self._session.begin() as session:
            row = await self._job(session, user_id, job_id)
            if row.event_date is None:
                raise HTTPException(409, "It has no event any more")
            _log(
                row,
                "event",
                row.event_date,
                event=row.event_kind or "other",
                result=outcome.result,
                text=outcome.text.strip(),
            )
            row.event_kind = row.event_date = row.event_time = None
            if outcome.result == "failed" and row.stage not in CLOSED:
                self._move(row, "rejected")
            return to_job(row)

    async def add_note(self, user_id: str, job_id: str, note: Note) -> Job:
        async with self._session.begin() as session:
            row = await self._job(session, user_id, job_id)
            if len(row.timeline) >= MAX_MOMENTS:
                raise HTTPException(400, "This timeline is full. Delete something from it first")
            _log(row, "note", note.day, text=note.text)
            return to_job(row)

    async def change_moment(
        self, user_id: str, job_id: str, moment_id: str, change: MomentChange
    ) -> Job:
        async with self._session.begin() as session:
            row = await self._job(session, user_id, job_id)
            old = next((m for m in row.timeline if m["id"] == moment_id), None)
            if old is None:
                raise HTTPException(404, "That is no longer in the timeline")
            text = old["text"] if change.text is None else change.text.strip()
            if old["type"] == "note" and not text:
                raise HTTPException(422, "Write what happened")
            day = change.day.isoformat() if change.day else old["day"]
            new = old | {"text": text, "day": day}
            row.timeline = [new if m["id"] == moment_id else m for m in row.timeline]
            if new["stage"] == "applied" and change.day:
                row.applied_on = change.day
            return to_job(row)

    async def remove_moment(self, user_id: str, job_id: str, moment_id: str) -> Job:
        async with self._session.begin() as session:
            row = await self._job(session, user_id, job_id)
            row.timeline = [m for m in row.timeline if m["id"] != moment_id]
            return to_job(row)

    async def export(self, user_id: str) -> str:
        """Everything as a spreadsheet file."""

        def safe(value: object) -> str:
            # Spreadsheets would run a text that starts like this as a formula.
            text = "" if value is None else str(value)
            return f"'{text}" if text.startswith(("=", "+", "-", "@", "\t")) else text

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            "Company,Role,Stage,Applied on,Apply by,Event,Event date,Event time,Reminder,"
            "Pay,Location,Type,Applied through,Portal,Job link,Website,Résumé,Contacts,Notes".split(
                ","
            )
        )
        for job in await self.all(user_id):
            contacts = "; ".join(" ".join(filter(None, (c.name, c.reach))) for c in job.contacts)
            event = EVENT_NAMES[job.event_kind or "other"] if job.event_date else ""
            reminder = (job.remind_local or "").replace("T", " ")
            values = (
                job.company, job.role, STAGE_NAMES[job.stage], job.applied_on, job.deadline,
                event, job.event_date, job.event_time, reminder, job.pay, job.location,
                (job.kind or "").replace("_", " "), (job.source or "").replace("_", " "),
                job.portal, job.job_url, job.website, job.resume, contacts, job.notes,
            )  # fmt: skip
            writer.writerow([safe(value) for value in values])
        return output.getvalue()

    # Reminders

    async def take_due_reminders(self) -> list[JobRow]:
        """Marks them as sent. Each goes to one caller only, even with several servers."""
        now = datetime.now(UTC)
        waiting = (
            JobRow.remind_at <= now,
            JobRow.reminded.is_(False),
            JobRow.stage.not_in(CLOSED),
            # Nobody needs the last day to apply once they have applied.
            or_(
                JobRow.remind_kind.is_(None),
                JobRow.remind_kind != "deadline",
                JobRow.stage == "saved",
            ),
        )
        async with self._session() as session:
            rows = (await session.scalars(select(JobRow).where(*waiting).limit(100))).all()
        taken = []
        for row in rows:
            async with self._session.begin() as session:
                claim = update(JobRow).where(JobRow.id == row.id, *waiting).values(reminded=True)
                if (await session.execute(claim)).rowcount and _utc(row.remind_at) > now - TOO_LATE:
                    taken.append(row)
        return taken

    async def give_back(self, row: JobRow) -> None:
        """Tries a reminder again later, unless it has been changed meanwhile."""
        async with self._session.begin() as session:
            await session.execute(
                update(JobRow)
                .where(JobRow.id == row.id, JobRow.remind_at == row.remind_at)
                .values(reminded=False)
            )


def describe(row: JobRow) -> str:
    """What a reminder says, such as "Interview on Fri 5 Jan at 10:00 AM"."""

    def on(day: date) -> str:
        return f"{day:%a} {day.day} {day:%b}"

    if row.remind_kind == "deadline":
        return f"Apply by {on(row.deadline)}" if row.deadline else "Time to apply"
    if row.remind_kind == "follow_up":
        return "Time to follow up"
    if row.event_date is None:
        return EVENT_NAMES.get(row.remind_kind or "", "Reminder").replace("Event", "Reminder")
    text = f"{EVENT_NAMES[row.event_kind or 'other']} on {on(row.event_date)}"
    if row.event_time:
        hour, minute = map(int, row.event_time.split(":"))
        text += f" at {hour % 12 or 12}:{minute:02} {'PM' if hour >= 12 else 'AM'}"
    return text


async def send_reminders(store: JobStore, pusher: Pusher) -> None:
    async def send(row: JobRow) -> None:
        title = f"{row.company}: {row.role}" if row.role else row.company
        address = f"/#jobs/{row.id}"
        sent = await pusher.send(row.user_id, title, describe(row), f"job-{row.id}", url=address)
        if not sent and _utc(row.remind_at) > datetime.now(UTC) - RETRY_FOR:
            await store.give_back(row)

    await asyncio.gather(*(send(row) for row in await store.take_due_reminders()))


async def remind_forever(store: JobStore, pusher: Pusher) -> None:
    while True:
        try:
            await send_reminders(store, pusher)
        except Exception:
            logger.exception("Could not send reminders about jobs")
        await asyncio.sleep(REMIND_EVERY_SECONDS)


router = APIRouter(prefix="/api/jobs", tags=["jobs"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_jobs(request: Request) -> JobStore:
    return request.app.state.jobs


Me = Annotated[User, Depends(current_user)]
Store = Annotated[JobStore, Depends(get_jobs)]


@router.get("")
async def everything(user: Me, store: Store) -> list[Job]:
    return await store.all(user.id)


@router.get("/export")
async def export(user: Me, store: Store) -> Response:
    # The mark at the start makes Excel read it as UTF-8.
    return Response(
        ("\ufeff" + await store.export(user.id)).encode(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="hisaab-jobs.csv"',
            "Cache-Control": "no-store",
        },
    )


@router.post("", status_code=201, dependencies=changes)
async def add(body: JobChange, user: Me, store: Store) -> Job:
    if not body.company:
        raise HTTPException(422, "Which company is it?")
    return await store.add(user.id, body)


@router.patch("/{job_id}", dependencies=changes)
async def change(job_id: str, body: JobChange, user: Me, store: Store) -> Job:
    return await store.change(user.id, job_id, body)


@router.delete("/{job_id}", status_code=204, dependencies=changes)
async def remove(job_id: str, user: Me, store: Store) -> None:
    await store.remove(user.id, job_id)


@router.post("/{job_id}/event", dependencies=changes)
async def finish_event(job_id: str, body: Outcome, user: Me, store: Store) -> Job:
    return await store.finish_event(user.id, job_id, body)


@router.post("/{job_id}/timeline", status_code=201, dependencies=changes)
async def add_note(job_id: str, body: Note, user: Me, store: Store) -> Job:
    return await store.add_note(user.id, job_id, body)


@router.patch("/{job_id}/timeline/{moment_id}", dependencies=changes)
async def change_moment(
    job_id: str, moment_id: str, body: MomentChange, user: Me, store: Store
) -> Job:
    return await store.change_moment(user.id, job_id, moment_id, body)


@router.delete("/{job_id}/timeline/{moment_id}", dependencies=changes)
async def remove_moment(job_id: str, moment_id: str, user: Me, store: Store) -> Job:
    return await store.remove_moment(user.id, job_id, moment_id)
