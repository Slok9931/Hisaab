import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update

import app.notes as module
from app.notes import LINES, NoteRow, read_content, read_lines
from tests.test_tasks import me, person  # noqa: F401


def words(text, **marks):
    return {"type": "text", "text": text, **marks}


def block(kind, *content, **attrs):
    return {"type": kind, "attrs": attrs, "content": list(content)}


def doc(*blocks):
    return block("doc", *blocks)


def save(client, note_id=None, version=0, token=None, status=200, **change):
    body = {"version": version, "save": token or uuid4().hex, "change": change}
    response = client.put(f"/api/notes/{note_id or uuid4().hex}", json=body)
    assert response.status_code == status, response.text
    return response.json()


def test_plain_text_and_checks():
    content = doc(
        block("heading", words("Trees"), level=1),
        block("paragraph", words("Know "), words("DFS", marks=[{"type": "bold"}]), words(".")),
        block(
            "taskList",
            block("taskItem", block("paragraph", words("Read")), checked=True),
            block("taskItem", block("paragraph", words("Solve")), checked=False),
        ),
        block("codeBlock", words("a\nb")),
        block("paragraph", words("one"), {"type": "hardBreak"}, words("two")),
    )
    assert read_content(content) == ("Trees\nKnow DFS.\nRead\nSolve\na\nb\none\ntwo", 1, 2)


def test_lines_keep_what_they_are():
    def item(kind, *content, **attrs):
        return block(kind, *content, **attrs)

    def text(value):
        return block("paragraph", words(value))

    content = doc(
        block("heading", words("Trees"), level=2),
        block("paragraph"),
        block(
            "bulletList",
            item("listItem", text("one"), block("bulletList", item("listItem", text("inner")))),
        ),
        block("orderedList", item("listItem", text("third")), start=3),
        block("taskList", item("taskItem", text("Read"), checked=True), item("taskItem")),
        block("blockquote", text("said")),
        block("codeBlock", words("if x:\n  y")),
        block("horizontalRule"),
        block(
            "table",
            block("tableRow", block("tableHeader", text("a")), block("tableCell", text("b"))),
        ),
    )
    found = [(x.kind, x.text, x.depth, x.number) for x in read_lines(content)]
    assert found == [
        ("heading", "Trees", 0, None),
        ("bullet", "one", 0, None),
        ("bullet", "inner", 1, None),
        ("number", "third", 0, 3),
        ("done", "Read", 0, None),
        ("quote", "said", 0, None),
        ("code", "if x:", 0, None),
        ("code", "  y", 0, None),
        ("rule", "", 0, None),
        ("row", "a · b", 0, None),
    ]
    assert len(read_lines(doc(*[text("x")] * 50))) == LINES


def test_older_notes_get_their_lines(app, client, me):  # noqa: F811
    note = save(me, content=doc(block("heading", words("Trees"), level=1)))

    async def forget():
        async with app.state.store.sessions.begin() as session:
            await session.execute(update(NoteRow).values(lines=None))

    client.portal.call(forget)
    assert me.get("/api/notes").json() == [note]
    assert note["lines"] == [{"kind": "heading", "text": "Trees", "depth": 0, "number": None}]


def test_write_change_and_read(me):  # noqa: F811
    content = doc(block("paragraph", words("Hello")))
    note = save(me, title="  First   note ", content=content, labels=["#College", "college", "DSA"])
    assert (note["title"], note["preview"], note["version"]) == ("First note", "Hello", 1)
    assert note["labels"] == ["College", "DSA"]
    changed = save(me, note["id"], 1, pinned=True, colour="blue")
    assert (changed["title"], changed["pinned"], changed["colour"]) == ("First note", True, "blue")
    assert changed["edited_at"] == note["edited_at"]
    assert me.get(f"/api/notes/{note['id']}").json() == changed | {"content": content}
    assert me.get("/api/notes").json() == [changed]
    assert save(me, note["id"], 2, colour=None)["colour"] is None


def test_half_an_emoji(me):  # noqa: F811
    """Some browsers cut them in two, and databases refuse that."""
    text = json.dumps(doc(block("paragraph", words("a\ud83d"))))
    note = uuid4().hex
    body = f'{{"version":0,"save":"{uuid4().hex}","change":{{"content":{text}}}}}'
    headers = {"Content-Type": "application/json"}
    assert me.put(f"/api/notes/{note}", content=body, headers=headers).status_code == 200
    assert me.get(f"/api/notes/{note}").json()["preview"] == "a?"


def test_two_devices(me):  # noqa: F811
    note = save(me, title="Mine")
    token = uuid4().hex
    second = save(me, note["id"], 1, token, title="From the phone")
    assert save(me, note["id"], 1, token, title="From the phone") == second  # sent again
    save(me, note["id"], 1, title="From the laptop", status=409)
    assert me.get(f"/api/notes/{note['id']}").json()["title"] == "From the phone"
    me.delete(f"/api/notes/{note['id']}")
    save(me, note["id"], 2, title="Too late", status=404)


def test_search(me):  # noqa: F811
    first = save(me, title="Graphs", content=doc(block("paragraph", words("Dijkstra 100% done"))))
    save(me, title="Shopping", content=doc(block("paragraph", words("Milk"))), labels=["Home"])
    find = lambda query: me.post("/api/notes/search", json={"query": query}).json()  # noqa: E731
    assert find("graph DIJKSTRA") == [first["id"]]
    assert find("100%") == [first["id"]] and find("%") == [first["id"]]
    assert len(find("home")) == 1
    assert find("graph milk") == find("  ") == []


def test_trash(app, client, me):  # noqa: F811
    notes = [save(me, title=str(n)) for n in range(3)]
    for note in notes[:2]:
        assert save(me, note["id"], 1, trashed=True)["trashed_at"]
    assert save(me, notes[0]["id"], 2, trashed=False)["trashed_at"] is None

    async def age():
        async with app.state.store.sessions.begin() as session:
            long_ago = datetime.now(UTC) - timedelta(days=31)
            await session.execute(
                update(NoteRow).where(NoteRow.trashed_at.is_not(None)).values(trashed_at=long_ago)
            )

    client.portal.call(age)
    assert {n["title"] for n in me.get("/api/notes").json()} == {"0", "2"}
    save(me, notes[2]["id"], 1, trashed=True)
    assert me.delete("/api/notes/trash").status_code == 204
    assert [n["title"] for n in me.get("/api/notes").json()] == ["0"]


def test_only_your_own(app, me):  # noqa: F811
    note = save(me, title="Secret")
    other = person(app, "other@example.com")
    url = f"/api/notes/{note['id']}"
    assert other.get("/api/notes").json() == []
    assert other.post("/api/notes/search", json={"query": "secret"}).json() == []
    assert other.get(url).status_code == other.delete(url).status_code == 404
    save(other, note["id"], 0, title="x", status=404)
    save(other, note["id"], 1, title="x", status=404)
    assert TestClient(app).get("/api/notes").status_code == 401
    assert me.delete(url, headers={"X-Requested-With": ""}).status_code == 403


@pytest.mark.parametrize(
    "change",
    [
        {"content": {"type": "paragraph"}},
        {"content": {"type": "doc", "content": "x"}},
        {"content": {"type": "doc", "content": ["x"]}},
        {"labels": [" # "]},
        {"labels": [str(n) for n in range(11)]},
        {"colour": "url(x)"},
        {"title": "x" * 301},
    ],
)
def test_refuses_nonsense(me, change):  # noqa: F811
    save(me, status=422, **change)


def test_limits(me, monkeypatch):  # noqa: F811
    deep = block("paragraph")
    for _ in range(100):
        deep = block("blockquote", deep)
    save(me, status=422, content=doc(deep))
    monkeypatch.setattr(module, "MAX_CONTENT", 100)
    save(me, status=422, content=doc(block("paragraph", words("x" * 100))))
    monkeypatch.setattr(module, "MAX_NOTES", 1)
    save(me)
    save(me, status=400)
