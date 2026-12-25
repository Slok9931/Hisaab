import asyncio
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.habits import HabitChange, HabitRow, HabitStore, next_reminder, send_reminders
from tests.test_tasks import me, person, run  # noqa: F401

TODAY = datetime.now(UTC).date()


def add(client, name="DSA", status=201, **fields):
    response = client.post("/api/habits", json={"name": name} | fields)
    assert response.status_code == status, response.text
    return response.json().get("id")


def mark(client, habit, count, day=TODAY, status=204):
    response = client.put(f"/api/habits/{habit}/marks/{day}", json={"count": count})
    assert response.status_code == status, response.text


def habits(client):
    return client.get("/api/habits").json()


def test_add_mark_change_remove(me):  # noqa: F811
    habit = add(me, " DSA ", goal=3, unit="problems", weekdays=[4, 0, 0])
    yesterday = TODAY - timedelta(days=1)
    mark(me, habit, 1)
    mark(me, habit, 3)
    mark(me, habit, 2, yesterday)
    [shown] = habits(me)
    assert (shown["name"], shown["weekdays"], shown["goal"]) == ("DSA", [0, 4], 3)
    assert shown["started"] == str(TODAY)
    assert shown["marks"] == {str(TODAY): 3, str(yesterday): 2}

    mark(me, habit, 0, yesterday)
    mark(me, habit, 0, yesterday)
    change = {"weekdays": None, "per_week": 4}
    assert me.patch(f"/api/habits/{habit}", json=change).status_code == 204
    [shown] = habits(me)
    assert (shown["marks"], shown["per_week"], shown["goal"]) == ({str(TODAY): 3}, 4, 3)

    assert me.delete(f"/api/habits/{habit}").status_code == 204
    assert habits(me) == []


def test_many_days_at_once(me):  # noqa: F811
    habit = add(me)
    days = [str(TODAY - timedelta(days=n)) for n in range(1, 401)]
    mark(me, habit, 5, days[0])
    url = f"/api/habits/{habit}/marks"
    assert me.put(url, json={"marks": dict.fromkeys(days, 1)}).status_code == 204
    assert habits(me)[0]["marks"] == dict.fromkeys(days, 1)
    assert me.put(url, json={"marks": dict.fromkeys(days[1:], 0)}).status_code == 204
    assert habits(me)[0]["marks"] == {days[0]: 1}
    # One wrong day, and nothing is changed.
    ahead = {days[1]: 1, str(TODAY + timedelta(days=9)): 1}
    assert me.put(url, json={"marks": ahead}).status_code == 422
    assert habits(me)[0]["marks"] == {days[0]: 1}


def test_refuses_nonsense(me):  # noqa: F811
    add(me, " ", status=422)
    add(me, goal=0, status=422)
    add(me, timezone="Mars/Base", status=422)
    add(me, weekdays=[1], per_week=3, status=422)
    habit = add(me, weekdays=[0, 1, 2, 3, 4, 5, 6], per_week=3)  # Every day is no choice.
    assert me.patch(f"/api/habits/{habit}", json={"weekdays": [1]}).status_code == 422
    mark(me, habit, 1, TODAY + timedelta(days=2), status=422)
    mark(me, habit, 1, TODAY - timedelta(days=1200), status=422)
    mark(me, habit, -1, status=422)
    mark(me, uuid4().hex, 1, status=404)


def test_only_your_own(app, me):  # noqa: F811
    habit = add(me)
    other = person(app, "other@example.com")
    assert habits(other) == []
    mark(other, habit, 1, status=404)
    assert other.patch(f"/api/habits/{habit}", json={"name": "x"}).status_code == 404
    assert other.delete(f"/api/habits/{habit}").status_code == 404


def test_next_reminder():
    row = HabitRow(remind_time="07:00", timezone="Asia/Kolkata", weekdays=None)
    friday = datetime(2026, 12, 25, 1, 0, tzinfo=UTC)  # 6:30 in India
    assert next_reminder(row, friday) == datetime(2026, 12, 25, 1, 30, tzinfo=UTC)
    assert next_reminder(row, friday + timedelta(minutes=30)).day == 26
    row.weekdays = [4]
    assert next_reminder(row, friday + timedelta(minutes=30)).date() == date(2027, 1, 1)
    row.remind_time = None
    assert next_reminder(row, friday) is None


def test_reminders(run):  # noqa: F811
    async def scenario(tasks, pusher):
        store = HabitStore(tasks._session)

        async def due(name, count=0, days=1, **fields):
            """One whose reminder is due now."""
            habit = await store.add("me", HabitChange(name=name, remind_time="12:00", **fields))
            monday = TODAY - timedelta(days=TODAY.weekday())
            for n in range(days if count else 0):
                await store.mark("me", habit, {monday + timedelta(days=n): count})
            async with store._session.begin() as session:
                (await session.get(HabitRow, habit)).remind_at = datetime.now(UTC)
            return habit

        await due("Read")
        await due("Water", goal=8, unit="glasses")
        await due("Gym", count=1, days=TODAY.weekday() + 1, per_week=TODAY.weekday() + 1)
        done = await due("Done")
        await store.mark("me", done, {TODAY: 1})
        await asyncio.gather(*(send_reminders(store, pusher) for _ in range(3)))
        await send_reminders(store, pusher)
        assert sorted(pusher.sent) == [
            ("Read", "Time for today's", "/#tasks/habits"),
            ("Water", "8 glasses today", "/#tasks/habits"),
        ]

        # One that couldn't be sent is tried again.
        pusher.sent.clear()
        pusher.works = False
        await due("Walk", per_week=3)
        await send_reminders(store, pusher)
        pusher.works = True
        await send_reminders(store, pusher)
        await send_reminders(store, pusher)
        assert ("Walk", "0 of 3 times this week", "/#tasks/habits") in pusher.sent
        assert len([s for s in pusher.sent if s[0] == "Walk"]) <= 2

        with pytest.raises(HTTPException):
            await store.change("me", "gone", HabitChange(name="x"))

    run(scenario)
