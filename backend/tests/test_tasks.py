import asyncio
import re
import sqlite3
from datetime import UTC, date, datetime, timedelta
from itertools import islice
from pathlib import Path
from types import SimpleNamespace
from typing import get_args

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.dialects import sqlite
from sqlalchemy.schema import CreateTable

from app.accounts import AccountStore
from app.looks import Icon
from app.tasks import TaskChange, TaskRow, TaskStore, later_times, send_reminders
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


def test_sections_have_an_icon_and_a_colour(me):
    look = {"icon": "work", "colour": "blue"}
    work = me.post("/api/tasks/sections", json={"name": "Work", **look}).json()
    assert work == {"id": work["id"], "name": "Work", **look}
    url = f"/api/tasks/sections/{work['id']}"
    assert me.patch(url, json={"name": "Office"}).json() == {**work, "name": "Office"}
    changed = {"name": "Office", "icon": "code", "colour": "accent"}
    assert me.patch(url, json=changed).json() == {"id": work["id"], **changed}
    assert me.get("/api/tasks").json()["sections"] == [{"id": work["id"], **changed}]
    for wrong in ({"icon": "nope"}, {"colour": "nope"}):
        assert me.post("/api/tasks/sections", json={"name": "x", **wrong}).status_code == 422


def test_the_web_app_and_the_server_know_the_same_icons():
    source = Path(__file__).parents[2] / "frontend/src/components/ui/CategoryIcon.tsx"
    drawn = source.read_text().split("ICONS: Record<string, LucideIcon> = {")[1].split("}")[0]
    assert set(re.findall(r"(\w+):", drawn)) == set(get_args(Icon))


def test_sections_keep_their_tasks_when_removed(me):
    work = me.post("/api/tasks/sections", json={"name": " Work "}).json()
    assert work["name"] == "Work"
    add(me, section_id=work["id"])
    me.patch(f"/api/tasks/sections/{work['id']}", json={"name": "Office"})
    assert me.get("/api/tasks").json()["sections"] == [
        {"id": work["id"], "name": "Office", "icon": "folder", "colour": "accent"}
    ]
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
        {"repeat": "weekly", "repeat_days": [7]},
        {"repeat": "daily", "repeat_left": 0},
        {"repeat": "daily", "repeat_left": 3, "repeat_until": "2030-01-01"},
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
    "repeat,days,first,expected",
    [
        ("daily", None, "2026-12-30", "12-31 01-01 01-02"),
        ("weekdays", None, "2026-12-24", "12-25 12-28 12-29"),
        ("weekly", None, "2026-12-24", "12-31 01-07 01-14"),
        ("weekly", [0, 2, 4], "2026-12-25", "12-28 12-30 01-01"),
        ("weekly", [3], "2026-12-24", "12-31 01-07 01-14"),
        ("monthly", None, "2026-12-31", "01-31 02-28 03-31"),
        ("yearly", None, "2027-02-28", "02-29 02-28 02-28"),
    ],
)
def test_days_a_task_repeats_on(repeat, days, first, expected):
    due = date.fromisoformat(first)
    row = TaskRow(
        due_date=due, repeat=repeat, repeat_days=days, month_day=29 if due.month == 2 else due.day
    )
    assert [f"{day:%m-%d}" for day, _ in islice(later_times(row), 3)] == expected.split()


def test_repeating_can_end():
    row = TaskRow(due_date=date(2026, 12, 24), repeat="daily", repeat_until=date(2026, 12, 26))
    assert [day.day for day, _ in later_times(row)] == [25, 26]
    row = TaskRow(due_date=date(2026, 12, 24), repeat="daily", repeat_left=3)
    assert [(day.day, left) for day, left in later_times(row)] == [(25, 2), (26, 1)]


def in_days(count):
    return (datetime.now(UTC).date() + timedelta(days=count)).isoformat()


def due(client):
    return [t["due_date"] for t in sorted(tasks(client), key=lambda t: t["due_date"])]


def test_a_missed_day_does_not_hold_up_the_next(me):
    add(me, due_date=in_days(-2), repeat="daily", steps=[{"text": "Warm up", "done": True}])
    assert due(me) == [in_days(n) for n in (-2, -1, 0, 1)]
    assert due(me) == [in_days(n) for n in (-2, -1, 0, 1)]  # and only once
    oldest, *others = sorted(tasks(me), key=lambda t: t["due_date"])
    assert len({t["series"] for t in tasks(me)}) == 1
    assert not any(t["steps"][0]["done"] for t in others)
    assert others[-1]["later"][:2] == [in_days(2), in_days(3)] and others[0]["later"] == []

    change(me, others[1], done=True)
    assert due(me) == [in_days(n) for n in (-2, -1, 1)]
    change(me, others[1], done=False)
    assert due(me) == [in_days(n) for n in (-2, -1, 0, 1)]


def test_a_long_absence_adds_only_the_last_week(me):
    add(me, due_date=in_days(-60), repeat="daily")
    assert due(me) == [in_days(-60), *(in_days(n) for n in range(-7, 2))]


def test_the_last_time_is_the_last(me):
    task = add(me, due_date=in_days(0), repeat="daily", repeat_left=2)
    first, last = sorted(tasks(me), key=lambda t: t["due_date"])
    assert (first["id"], last["repeat_left"], last["later"]) == (task["id"], 1, [])
    change(me, first, done=True)
    change(me, last, done=True)
    assert tasks(me) == []


def test_changes_reach_the_later_ones_but_not_a_new_day(me):
    task = add(me, title="Run", due_date=in_days(0), repeat="daily", steps=[{"text": "Shoes"}])
    change(me, task, title="Run 5 km", priority=2, remind_local=f"{in_days(0)}T07:00")
    today, tomorrow = sorted(tasks(me), key=lambda t: t["due_date"])
    assert (tomorrow["title"], tomorrow["priority"]) == ("Run 5 km", 2)
    assert tomorrow["remind_local"] == f"{in_days(1)}T07:00"
    change(me, today, steps=[{"text": "Shoes", "done": True}])
    change(me, today, due_date=in_days(3), remind_local=f"{in_days(3)}T07:00")
    assert due(me) == [in_days(1), in_days(3)]
    assert [t["steps"][0]["done"] for t in tasks(me)].count(True) == 1

    # Changing the last one's day moves what comes after it.
    change(me, tomorrow, due_date=in_days(2))
    assert next(t for t in tasks(me) if t["id"] == tomorrow["id"])["later"][0] == in_days(3)


def test_a_new_rule_replaces_the_later_ones(me):
    task = add(me, due_date=in_days(-1), repeat="daily")
    done = next(t for t in tasks(me) if t["due_date"] == in_days(0))
    change(me, done, done=True)
    change(me, task, repeat="daily", repeat_until=in_days(2))
    assert due(me) == [in_days(-1), in_days(1)]  # today's is done already
    assert max(tasks(me), key=lambda t: t["due_date"])["later"] == [in_days(2)]
    change(me, task, repeat="none")
    assert due(me) == [in_days(-1)]
    assert tasks(me)[0]["repeat_until"] is None


def test_delete_one_time_or_all_later_ones(me):
    task = add(me, due_date=in_days(0), repeat="weekly")
    following = max(tasks(me), key=lambda t: t["due_date"])
    me.delete(f"/api/tasks/{following['id']}")
    assert due(me) == [in_days(0), in_days(14)]
    me.delete(f"/api/tasks/{task['id']}?later=true")
    assert tasks(me) == []

    task = add(me, due_date=in_days(-1), repeat="daily")
    today = next(t for t in tasks(me) if t["due_date"] == in_days(0))
    me.delete(f"/api/tasks/{today['id']}?later=true")
    assert due(me) == [in_days(-1)]
    assert me.delete(f"/api/tasks/{task['id']}").status_code == 204
    assert tasks(me) == []


def test_an_older_database_gets_the_new_columns(tmp_path):
    path = tmp_path / "old.db"
    with sqlite3.connect(path) as old:
        create = str(CreateTable(TaskRow.__table__).compile(dialect=sqlite.dialect()))
        for name in ("repeat_days", "repeat_until", "repeat_left", "series", "slot"):
            create = re.sub(rf"\n\t{name} [^\n]*", "", create)
        old.execute(create)
        old.execute(
            "INSERT INTO tasks (id, user_id, title, notes, steps, priority, due_date, timezone,"
            " repeat, reminded, created_at) VALUES ('a', 'me', 'Old', '', '[]', 0, ?, 'UTC',"
            " 'daily', 0, '2026-01-01 00:00:00')",
            [in_days(-1)],
        )

    async def scenario():
        for _ in range(2):  # Starting again changes nothing.
            accounts = AccountStore(make_settings(f"sqlite+aiosqlite:///{path}"))
            await accounts.open()
            found = (await TaskStore(accounts.sessions).everything("me")).tasks
            await accounts.close()
            assert [str(t.due_date) for t in found] == [in_days(n) for n in (-1, 0, 1)]

    asyncio.run(scenario())


# Reminders


class FakePusher:
    def __init__(self):
        self.sent, self.works = [], True

    async def send(self, user_id, title, body, tag, url, task=None):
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


def test_the_reminder_of_a_missed_task_does_not_need_you(run, monkeypatch):
    """Nobody opens Hisaab or ticks anything, yet each day's reminder is sent."""

    async def scenario(store, pusher):
        when = datetime.now(UTC).replace(second=0, microsecond=0)
        await store.add(
            "me",
            TaskChange(
                title="Pill",
                due_date=when.date(),
                repeat="daily",
                remind_local=when.strftime("%Y-%m-%dT%H:%M"),
            ),
        )
        for days in range(3):
            now = when + timedelta(days=days, seconds=30)
            clock = SimpleNamespace(
                now=lambda zone=None, now=now: now, fromisoformat=datetime.fromisoformat
            )
            monkeypatch.setattr("app.tasks.datetime", clock)
            await store.prepare()
            await send_reminders(store, pusher)
            assert len(pusher.sent) == days + 1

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
