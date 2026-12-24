import asyncio
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.accounts import AccountStore
from app.tasks import TaskChange, TaskStore, next_due, send_reminders
from tests.conftest import HEADERS, FakeGoogle, sign_in
from tests.test_accounts import make_settings


def person(app, email="me@example.com"):
    client = TestClient(app, headers=HEADERS)
    app.state.oauth.google = FakeGoogle()
    app.state.oauth.google.email = email
    sign_in(client)
    return client


@pytest.fixture
def me(app, client):
    return person(app)


def add(client, title="Buy milk", **fields):
    response = client.post("/api/tasks", json={"title": title} | fields)
    assert response.status_code == 201, response.text
    return response.json()


def change(client, task, **fields):
    response = client.patch(f"/api/tasks/{task['id']}", json=fields)
    assert response.status_code == 200, response.text
    return response.json()


def tasks(client, done=False):
    return [t for t in client.get("/api/tasks").json()["tasks"] if bool(t["completed_at"]) == done]


def test_needs_sign_in_and_app_header(app, client):
    assert TestClient(app).get("/api/tasks").status_code == 401
    me = person(app)
    assert (
        me.post("/api/tasks", json={"title": "x"}, headers={"X-Requested-With": ""}).status_code
        == 403
    )


def test_add_change_complete_reopen_delete(me):
    task = add(me, notes="2 litres", priority=3, steps=[{"text": "Go out"}])
    assert (task["notes"], task["priority"], task["steps"][0]["done"]) == ("2 litres", 3, False)
    assert change(me, task, title="Buy oat milk")["notes"] == "2 litres"
    assert change(me, task, done=True)["completed_at"]
    assert tasks(me) == [] and len(tasks(me, done=True)) == 1
    change(me, task, done=False)
    assert tasks(me)[0]["title"] == "Buy oat milk"
    assert me.delete(f"/api/tasks/{task['id']}").status_code == 204
    assert me.patch(f"/api/tasks/{task['id']}", json={"done": True}).status_code == 404


def test_sections_keep_their_tasks_when_removed(me):
    work = me.post("/api/tasks/sections", json={"name": " Work "}).json()
    assert work["name"] == "Work"
    add(me, section_id=work["id"])
    me.patch(f"/api/tasks/sections/{work['id']}", json={"name": "Office"})
    assert me.get("/api/tasks").json()["sections"] == [{"id": work["id"], "name": "Office"}]
    assert me.delete(f"/api/tasks/sections/{work['id']}").status_code == 204
    assert tasks(me)[0]["section_id"] is None


def test_people_never_see_or_change_each_others_tasks(app, me):
    task = add(me)
    section = me.post("/api/tasks/sections", json={"name": "Mine"}).json()
    other = person(app, "b@example.com")
    assert other.get("/api/tasks").json() == {"sections": [], "tasks": []}
    path = f"/api/tasks/{task['id']}"
    assert other.patch(path, json={"title": "Hacked"}).status_code == 404
    assert other.delete(path).status_code == 404
    assert other.post(f"{path}/snooze", json={"minutes": 5}).status_code == 404
    assert other.delete(f"/api/tasks/sections/{section['id']}").status_code == 404
    assert (
        other.post("/api/tasks", json={"title": "x", "section_id": section["id"]}).status_code
        == 404
    )
    change(me, task, done=True)
    other.delete("/api/tasks/completed")
    assert len(tasks(me, done=True)) == 1
    me.delete("/api/tasks/completed")
    assert tasks(me, done=True) == []


@pytest.mark.parametrize(
    "fields",
    [
        {"title": "  "},
        {"priority": 4},
        {"due_time": "25:00"},
        {"due_date": "2026-02-30"},
        {"timezone": "Mars/Base"},
        {"timezone": "../../etc/passwd"},
        {"remind_local": "tomorrow"},
        {"remind_local": "2026-13-01T10:00"},
        {"repeat": "hourly"},
    ],
)
def test_invalid_details_are_rejected(me, fields):
    assert me.post("/api/tasks", json={"title": "x"} | fields).status_code == 422


def test_removing_the_date_also_removes_what_depends_on_it(me):
    task = add(me, due_date="2030-01-05", due_time="10:00", repeat="weekly")
    task = change(me, task, due_date=None)
    assert (task["due_time"], task["repeat"]) == (None, "none")


def test_completing_a_repeating_task_creates_the_next_once(me):
    task = add(
        me,
        due_date="2030-01-31",
        repeat="monthly",
        remind_local="2030-01-30T09:00",
        timezone="Asia/Kolkata",
        steps=[{"text": "Pay", "done": True}],
    )
    change(me, task, done=True)
    change(me, task, done=True)
    [following] = tasks(me)
    assert following["due_date"] == "2030-02-28"
    assert following["remind_local"] == "2030-02-27T09:00"
    assert following["steps"][0]["done"] is False
    change(me, task, done=False)  # undo
    assert [t["id"] for t in tasks(me)] == [task["id"]]

    change(me, task, done=True)
    change(me, tasks(me)[0], done=True)
    assert tasks(me)[0]["due_date"] == "2030-03-31"


@pytest.mark.parametrize(
    "due,repeat,today,expected",
    [
        ("2026-12-24", "daily", "2026-12-24", "2026-12-25"),
        ("2026-12-20", "daily", "2026-12-24", "2026-12-25"),
        ("2026-12-30", "daily", "2026-12-24", "2026-12-31"),
        ("2026-12-25", "weekdays", "2026-12-25", "2026-12-28"),
        ("2026-12-10", "weekly", "2026-12-24", "2026-12-31"),
        ("2026-12-24", "weekly", "2026-12-20", "2026-12-31"),
        ("2026-10-31", "monthly", "2026-12-24", "2026-12-31"),
        ("2028-02-29", "yearly", "2028-02-29", "2029-02-28"),
    ],
)
def test_next_due(due, repeat, today, expected):
    due = date.fromisoformat(due)
    assert next_due(due, repeat, due.day, date.fromisoformat(today)).isoformat() == expected


# Reminders


class FakePusher:
    def __init__(self):
        self.sent, self.works = [], True

    async def send(self, user_id, title, body, tag, url, task):
        self.sent.append((title, body, url))
        return int(self.works)


@pytest.fixture
def run(tmp_path):
    def run(scenario):
        async def whole():
            accounts = AccountStore(make_settings(f"sqlite+aiosqlite:///{tmp_path}/t.db"))
            await accounts.open()
            await scenario(TaskStore(accounts.sessions), FakePusher())
            await accounts.close()

        asyncio.run(whole())

    return run


def local(minutes):
    """A reminder this many minutes from now, on a clock in India."""
    moment = datetime.now(UTC) + timedelta(hours=5, minutes=30 + minutes)
    return {"remind_local": moment.strftime("%Y-%m-%dT%H:%M"), "timezone": "Asia/Kolkata"}


def test_reminders_are_sent_once_and_only_when_due(run):
    async def scenario(store, pusher):
        due = await store.add(
            "me", TaskChange(title="Call", due_date="2026-12-24", due_time="17:05", **local(0))
        )
        await store.add("me", TaskChange(title="Later", **local(5)))
        await store.add("me", TaskChange(title="Set for the past", **local(-30)))
        done = await store.add("me", TaskChange(title="Done", **local(0)))
        await store.change("me", done.id, TaskChange(done=True))
        await asyncio.gather(*(send_reminders(store, pusher) for _ in range(3)))
        await send_reminders(store, pusher)
        assert pusher.sent == [("Call", "Due Thu 24 Dec at 5:05 PM", f"/#tasks/{due.id}")]

        # Editing something else doesn't repeat it. Choosing a new time does.
        await store.change("me", due.id, TaskChange(title="Call home"))
        await send_reminders(store, pusher)
        assert len(pusher.sent) == 1
        snoozed = await store.snooze("me", due.id, 60)
        assert snoozed.remind_local == local(60)["remind_local"]
        await send_reminders(store, pusher)
        assert len(pusher.sent) == 1

    run(scenario)


def test_a_reminder_that_could_not_be_sent_is_tried_again(run):
    async def scenario(store, pusher):
        await store.add("me", TaskChange(title="Call", **local(0)))
        pusher.works = False
        await send_reminders(store, pusher)
        pusher.works = True
        await send_reminders(store, pusher)
        await send_reminders(store, pusher)
        assert len(pusher.sent) == 2

    run(scenario)


def test_reminders_wait_for_a_sleeping_server_but_not_for_days(run, monkeypatch):
    async def scenario(store, pusher):
        await store.add("me", TaskChange(title="Call", **local(1)))

        def at(**ahead):
            now = datetime.now(UTC) + timedelta(**ahead)
            clock = SimpleNamespace(now=lambda zone=None: now, fromisoformat=datetime.fromisoformat)
            monkeypatch.setattr("app.tasks.datetime", clock)

        at(days=3)
        await send_reminders(store, pusher)
        assert pusher.sent == []

    run(scenario)
