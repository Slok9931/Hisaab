"""Notes with formatted text.

A note's text is a tree of blocks as the editor (Tiptap) makes it. The server reads its plain text
for searching and previews, and otherwise keeps it as it is.
"""

import json
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from itertools import islice
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Request
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import Boolean, DateTime, Integer, String, Text, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, defer, mapped_column

from app.accounts import Base
from app.auth import User, current_user, require_app_request
from app.looks import Colour

MAX_NOTES = 2000
MAX_CONTENT = 500_000  # Characters, with the formatting.
MAX_DEPTH = 60
MAX_LABELS = 10
PREVIEW = 280
LINES = 12  # Of the preview with its formatting.
LINE = 160
TRASH_DAYS = 30


class NoteRow(Base):
    __tablename__ = "notes"

    # Chosen by the browser, so that a new note can be written in before the server knows it.
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    title: Mapped[str] = mapped_column(String(300), default="")
    content: Mapped[str] = mapped_column(Text, default="")
    text: Mapped[str] = mapped_column(Text, default="")  # What it says, without formatting.
    preview: Mapped[str] = mapped_column(String(PREVIEW), default="")
    # How it starts, line by line, see read_lines. None for notes from before there was this.
    lines: Mapped[str | None] = mapped_column(Text)
    done: Mapped[int] = mapped_column(Integer, default=0)  # of its checklists
    todo: Mapped[int] = mapped_column(Integer, default=0)
    labels: Mapped[str] = mapped_column(Text, default="[]")
    colour: Mapped[str | None] = mapped_column(String(16))
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    # Grows with every change, to notice when two devices change the same note.
    version: Mapped[int] = mapped_column(Integer)
    last_save: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    edited_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    trashed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


# What a note says

_BLOCKS = {"paragraph", "heading", "codeBlock", "detailsSummary", "horizontalRule"}


def _walk(node: Any, depth: int = 0) -> Iterator[tuple[str, dict]]:
    if not isinstance(node, dict) or depth > MAX_DEPTH:
        raise ValueError("This note can't be read")
    yield "start", node
    children = node.get("content", [])
    if not isinstance(children, list):
        raise ValueError("This note can't be read")
    for child in children:
        yield from _walk(child, depth + 1)
    yield "end", node


def read_content(content: dict) -> tuple[str, int, int]:
    """The plain text, a line for each block, and how many checks are done and to do in all."""
    parts: list[str] = []
    done = total = 0
    for moment, node in _walk(content):
        kind = node.get("type")
        if moment == "end":
            if kind in _BLOCKS:
                parts.append("\n")
        elif kind == "text":
            parts.append(str(node.get("text", "")))
        elif kind == "hardBreak":
            parts.append("\n")
        elif kind == "taskItem":
            total += 1
            done += bool((node.get("attrs") or {}).get("checked"))
    lines = (line.strip() for line in "".join(parts).replace("\x00", "").splitlines())
    return "\n".join(line for line in lines if line), done, total


class Line(BaseModel):
    kind: Literal[
        "text", "heading", "bullet", "number", "todo", "done", "quote", "code", "row", "rule"
    ]
    text: str = ""
    depth: int = 0  # Lists inside lists.
    number: int | None = None


_LISTS = {"bulletList", "orderedList", "taskList"}


def _attrs(node: dict) -> dict:
    attrs = node.get("attrs")
    return attrs if isinstance(attrs, dict) else {}


def _line(kind: str, text: str, **more: Any) -> Line | None:
    text = text.replace("\x00", "")
    text = text.rstrip() if kind == "code" else " ".join(text.split())
    return Line(kind=kind, text=text[:LINE], **more) if text or kind == "rule" else None


def _lines(nodes: list[dict], kind: str = "text", depth: int = 0) -> Iterator[Line | None]:
    for node in nodes:
        name, inside = node.get("type"), node.get("content", [])
        if name in _LISTS:
            first = _attrs(node).get("start")
            for number, item in enumerate(inside, first if isinstance(first, int) else 1):
                more = {"depth": min(depth, 3)}
                if name == "bulletList":
                    mark = "bullet"
                elif name == "orderedList":
                    mark, more["number"] = "number", number
                else:
                    mark = "done" if _attrs(item).get("checked") else "todo"
                start, *rest = item.get("content", []) or [{}]
                yield _line(mark, read_content(start)[0], **more)
                yield from _lines(rest, kind, depth + 1)
        elif name == "table":
            for row in inside:
                cells = (" ".join(read_content(c)[0].split()) for c in row.get("content", []))
                yield _line("row", " · ".join(cell for cell in cells if cell))
        elif name == "horizontalRule":
            yield _line("rule", "")
        elif name == "codeBlock":
            code = "".join(str(part.get("text", "")) for part in inside)
            yield from (_line("code", line) for line in code.splitlines())
        elif name in _BLOCKS:
            mark = "heading" if name == "heading" else kind
            yield from (_line(mark, line) for line in read_content(node)[0].splitlines())
        else:
            yield from _lines(inside, "quote" if name == "blockquote" else kind, depth)


def read_lines(content: dict) -> list[Line]:
    """How a note starts, with what each line is, so that a preview can look like the note."""
    return list(islice(filter(None, _lines(content.get("content", []))), LINES))


def _dump(lines: list[Line]) -> str:
    return json.dumps([x.model_dump(exclude_defaults=True) for x in lines], ensure_ascii=False)


# Fields


def _whole(value: Any) -> Any:
    """Without halves of emojis, which can't be stored."""
    return json.loads(json.dumps(value, ensure_ascii=False).encode(errors="replace"))


def _content(value: dict) -> dict:
    if value.get("type") != "doc":
        raise ValueError("This note can't be read")
    if len(json.dumps(value, ensure_ascii=False)) > MAX_CONTENT:
        raise ValueError("This note is too long. Split it into two")
    read_content(value)
    return _whole(value)


def _title(value: str) -> str:
    return " ".join(value.replace("\x00", "").split())


def _label(value: str) -> str:
    value = _title(value).lstrip("#").strip()
    if not value:
        raise ValueError("The label needs a name")
    return value


def _labels(values: list[str]) -> list[str]:
    """Each once, whichever way it is capitalised."""
    return list({value.casefold(): value for value in reversed(values)}.values())[::-1]


Label = Annotated[str, Field(max_length=30), AfterValidator(_label)]
NoteId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]


class NoteChange(BaseModel):
    title: Annotated[str, Field(max_length=300), AfterValidator(_title)] = ""
    content: Annotated[dict[str, Any], AfterValidator(_content)] = Field(
        default_factory=lambda: {"type": "doc", "content": []}
    )
    labels: Annotated[list[Label], Field(max_length=MAX_LABELS), AfterValidator(_labels)] = []
    colour: Colour | None = None
    pinned: bool = False
    trashed: bool = False


class NoteSave(BaseModel):
    """Only what is set in `change` is changed."""

    version: int = Field(ge=0)  # The one that was changed. 0 for a new note.
    save: str = Field(pattern=r"^[0-9a-f]{32}$")  # The same when it is sent again.
    change: NoteChange


class Summary(BaseModel):
    id: str
    title: str
    preview: str
    lines: list[Line]
    done: int
    todo: int
    labels: list[str]
    colour: str | None
    pinned: bool
    version: int
    created_at: datetime
    edited_at: datetime
    trashed_at: datetime | None


class Note(Summary):
    content: dict[str, Any]


def _aware(moment: datetime | None) -> datetime | None:
    return moment.replace(tzinfo=UTC) if moment and moment.tzinfo is None else moment  # SQLite


def to_summary(row: NoteRow) -> Summary:
    return Summary(
        id=row.id,
        title=row.title,
        preview=row.preview,
        lines=json.loads(row.lines or "[]"),
        done=row.done,
        todo=row.todo,
        labels=json.loads(row.labels),
        colour=row.colour,
        pinned=row.pinned,
        version=row.version,
        created_at=_aware(row.created_at),
        edited_at=_aware(row.edited_at),
        trashed_at=_aware(row.trashed_at),
    )


class NoteStore:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._session = sessions

    async def all(self, user_id: str) -> list[Summary]:
        """Without what is in them. Also empties the trash of what is old."""
        old = datetime.now(UTC) - timedelta(days=TRASH_DAYS)
        async with self._session.begin() as session:
            await session.execute(
                delete(NoteRow).where(NoteRow.user_id == user_id, NoteRow.trashed_at < old)
            )
            old_ones = select(NoteRow).where(NoteRow.user_id == user_id, NoteRow.lines.is_(None))
            for row in await session.scalars(old_ones):
                row.lines = _dump(read_lines(json.loads(row.content)))
            rows = await session.scalars(
                select(NoteRow)
                .where(NoteRow.user_id == user_id)
                .options(defer(NoteRow.content), defer(NoteRow.text))
                .order_by(NoteRow.edited_at.desc())
            )
            return [to_summary(row) for row in rows]

    async def search(self, user_id: str, query: str) -> list[str]:
        """The ids of the notes that have every word somewhere."""
        words = query.split()
        if not words:
            return []
        found = select(NoteRow.id).where(NoteRow.user_id == user_id)
        for word in words[:10]:
            fields = (NoteRow.title, NoteRow.text, NoteRow.labels)
            found = found.where(or_(*(f.icontains(word, autoescape=True) for f in fields)))
        async with self._session() as session:
            return list(await session.scalars(found))

    async def _note(
        self, session: AsyncSession, user_id: str, note_id: str, lock: bool = False
    ) -> NoteRow:
        row = await session.get(NoteRow, note_id, with_for_update=lock)
        if row is None or row.user_id != user_id:
            raise HTTPException(404, "That note no longer exists")
        return row

    async def one(self, user_id: str, note_id: str) -> Note:
        async with self._session() as session:
            row = await self._note(session, user_id, note_id)
            return Note(**to_summary(row).model_dump(), content=json.loads(row.content))

    async def save(self, user_id: str, note_id: str, body: NoteSave) -> Summary:
        try:
            return await self._save(user_id, note_id, body)
        except IntegrityError:  # Sent twice at the same moment.
            return await self._save(user_id, note_id, body)

    async def _save(self, user_id: str, note_id: str, body: NoteSave) -> Summary:
        now = datetime.now(UTC)
        change = body.change.model_dump(exclude_unset=True)
        async with self._session.begin() as session:
            row = await session.get(NoteRow, note_id, with_for_update=True)
            if row is None and body.version == 0:
                mine = select(func.count()).where(NoteRow.user_id == user_id)
                if (await session.scalar(mine) or 0) >= MAX_NOTES:
                    raise HTTPException(400, f"{MAX_NOTES} notes is the most there can be")
                row = NoteRow(id=note_id, user_id=user_id, version=0, created_at=now, edited_at=now)
                row.trashed_at = None
                change = body.change.model_dump()
                session.add(row)
            elif row is None or row.user_id != user_id:
                raise HTTPException(404, "That note no longer exists")
            elif row.last_save == body.save:  # The answer didn't arrive the first time.
                return to_summary(row)
            elif row.version != body.version:
                raise HTTPException(409, "This note was changed somewhere else")
            if "content" in change:
                text, done, todo = read_content(change["content"])
                row.content = json.dumps(change["content"], ensure_ascii=False)
                row.text, row.done, row.todo = text, done, todo
                row.preview = text[:PREVIEW]
                row.lines = _dump(read_lines(change["content"]))
            if "labels" in change:
                row.labels = json.dumps(change["labels"], ensure_ascii=False)
            for name in ("title", "colour", "pinned"):
                if name in change:
                    setattr(row, name, change[name])
            if "trashed" in change and change["trashed"] != (row.trashed_at is not None):
                row.trashed_at = now if change["trashed"] else None
            if change.keys() & {"title", "content"}:
                row.edited_at = now  # Pinning one doesn't move it to the top.
            row.version += 1
            row.last_save = body.save
            await session.flush()
            return to_summary(row)

    async def remove(self, user_id: str, note_id: str) -> None:
        async with self._session.begin() as session:
            await session.delete(await self._note(session, user_id, note_id))

    async def empty_trash(self, user_id: str) -> None:
        async with self._session.begin() as session:
            await session.execute(
                delete(NoteRow).where(NoteRow.user_id == user_id, NoteRow.trashed_at.is_not(None))
            )


# The page

router = APIRouter(prefix="/api/notes", tags=["notes"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_notes(request: Request) -> NoteStore:
    return request.app.state.notes


Me = Annotated[User, Depends(current_user)]
Store = Annotated[NoteStore, Depends(get_notes)]


class Search(BaseModel):
    query: str = Field(max_length=200)


@router.get("")
async def everything(user: Me, store: Store) -> list[Summary]:
    return await store.all(user.id)


@router.post("/search", dependencies=changes)
async def search(body: Search, user: Me, store: Store) -> list[str]:
    return await store.search(user.id, body.query)


@router.delete("/trash", status_code=204, dependencies=changes)
async def empty_trash(user: Me, store: Store) -> None:
    await store.empty_trash(user.id)


@router.get("/{note_id}")
async def one(note_id: NoteId, user: Me, store: Store) -> Note:
    return await store.one(user.id, note_id)


@router.put("/{note_id}", dependencies=changes)
async def save(note_id: NoteId, body: NoteSave, user: Me, store: Store) -> Summary:
    """Makes the note if it is new."""
    return await store.save(user.id, note_id, body)


@router.delete("/{note_id}", status_code=204, dependencies=changes)
async def remove(note_id: NoteId, user: Me, store: Store) -> None:
    await store.remove(user.id, note_id)
