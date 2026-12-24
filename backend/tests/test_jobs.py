import asyncio
import csv
import io
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app.jobs import JobChange, JobStore, Outcome, send_reminders
from tests.test_tasks import local, me, person, run  # noqa: F401

TODAY = datetime.now(UTC).date()


def day(count):
    return str(TODAY + timedelta(days=count))


def add(client, company="Infosys", **fields):
    response = client.post("/api/jobs", json={"company": company} | fields)
    assert response.status_code == 201, response.text
    return response.json()


def change(client, job, **fields):
    response = client.patch(f"/api/jobs/{job['id']}", json=fields)
    assert response.status_code == 200, response.text
    return response.json()


def steps(job):
    return [(m["stage"] or m["type"], m["day"]) for m in job["timeline"]]


def test_needs_sign_in_and_app_header(app, client):
    assert TestClient(app).get("/api/jobs").status_code == 401
    assert TestClient(app).get("/api/jobs/export").status_code == 401
    mine = person(app)
    headers = {"X-Requested-With": ""}
    assert mine.post("/api/jobs", json={"company": "x"}, headers=headers).status_code == 403


def test_add_change_and_delete(me):  # noqa: F811
    contacts = [{"name": "Asha", "reach": "asha@example.com"}]
    job = add(me, " Infosys ", role="SDE", website="infosys.com", pay="9 LPA", contacts=contacts)
    assert (job["company"], job["stage"], job["website"]) == (
        "Infosys", "saved", "https://infosys.com",
    )  # fmt: skip
    changed = change(me, job, notes="Ask about bond", source="campus")
    assert (changed["role"], changed["contacts"]) == ("SDE", contacts)
    assert me.get("/api/jobs").json() == [changed]
    assert me.delete(f"/api/jobs/{job['id']}").status_code == 204
    assert me.get("/api/jobs").json() == []
    assert me.patch(f"/api/jobs/{job['id']}", json={"role": "x"}).status_code == 404


@pytest.mark.parametrize(
    "fields",
    [
        {"company": "  "},
        {"company": None},
        {"stage": "hired"},
        {"website": "javascript:alert(1)"},
        {"job_url": "data:text/html,x"},
        {"job_url": "https://a b.com"},
        {"job_url": "nowhere"},
        {"event_time": "25:00"},
        {"applied_on": "1890-01-01"},
        {"remind_local": "tomorrow"},
        {"timezone": "Mars/Base"},
        {"contacts": [{"name": "x"}] * 21},
    ],
)
def test_refuses_what_makes_no_sense(me, fields):  # noqa: F811
    assert me.post("/api/jobs", json={"company": "Infosys"} | fields).status_code == 422


def test_the_timeline_follows_the_stage(me):  # noqa: F811
    job = add(me)
    assert steps(job) == [("saved", day(0))]
    job = change(me, job, stage="applied")
    assert job["applied_on"] == day(0) and steps(job)[1:] == [("applied", day(0))]
    # Correcting the date corrects the timeline, and the other way round.
    job = change(me, job, applied_on=day(-3))
    assert steps(job)[1] == ("applied", day(-3))
    url = f"/api/jobs/{job['id']}/timeline/{job['timeline'][1]['id']}"
    assert me.patch(url, json={"day": day(-4)}).json()["applied_on"] == day(-4)
    # Taking a move back at once leaves no trace.
    assert steps(change(me, job, stage="interview"))[-1] == ("interview", day(0))
    assert len(change(me, job, stage="applied")["timeline"]) == 2


def test_one_you_applied_to_earlier_starts_with_that(me):  # noqa: F811
    job = add(me, stage="interview", applied_on=day(-9))
    assert steps(job) == [("applied", day(-9)), ("interview", day(0))]
    assert steps(add(me, stage="applied", applied_on=day(-9))) == [("applied", day(-9))]


def test_your_own_notes_in_the_timeline(me):  # noqa: F811
    job = add(me)
    url = f"/api/jobs/{job['id']}/timeline"
    job = me.post(url, json={"text": " HR called ", "day": day(-1)}).json()
    note = job["timeline"][-1]
    assert (note["type"], note["text"], note["day"]) == ("note", "HR called", day(-1))
    assert me.post(url, json={"text": " ", "day": day(0)}).status_code == 422
    job = me.patch(f"{url}/{note['id']}", json={"text": "HR mailed"}).json()
    assert job["timeline"][-1] == note | {"text": "HR mailed"}
    assert me.patch(f"{url}/{note['id']}", json={"text": ""}).status_code == 422
    assert me.patch(f"{url}/nothing", json={"text": "x"}).status_code == 404
    assert len(me.delete(f"{url}/{note['id']}").json()["timeline"]) == 1


def test_how_an_event_went(me):  # noqa: F811
    event = {"event_kind": "test", "event_date": day(-1), "event_time": "10:00"}
    job = add(me, stage="test", **event)
    url = f"/api/jobs/{job['id']}/event"
    job = me.post(url, json={"result": "cleared", "text": "Two graphs questions"}).json()
    done = job["timeline"][-1]
    assert (done["event"], done["result"], done["day"]) == ("test", "cleared", day(-1))
    assert (job["event_date"], job["event_time"], job["stage"]) == (None, None, "test")
    assert me.post(url, json={"result": "cleared"}).status_code == 409
    change(me, job, event_kind="interview", event_date=day(0))
    assert me.post(url, json={"result": "failed"}).json()["stage"] == "rejected"


def test_where_you_applied_and_assignments(me):  # noqa: F811
    event = {"event_kind": "assignment", "event_date": day(2)}
    job = add(me, stage="test", portal=" Internshala ", **event)
    assert (job["portal"], job["event_kind"]) == ("Internshala", "assignment")
    assert add(me)["portal"] == ""
    row = next(csv.DictReader(io.StringIO(me.get("/api/jobs/export").text.lstrip("\ufeff"))))
    assert (row["Portal"], row["Stage"], row["Event"]) == (
        "Internshala", "Assessment", "Assignment",
    )  # fmt: skip


def test_others_can_not_see_or_change_yours(app, client):
    job = add(person(app))
    other = person(app, "other@example.com")
    assert other.get("/api/jobs").json() == []
    url = f"/api/jobs/{job['id']}"
    moment = f"{url}/timeline/{job['timeline'][0]['id']}"
    assert other.patch(url, json={"role": "x"}).status_code == 404
    assert other.delete(url).status_code == 404
    assert other.post(f"{url}/event", json={"result": "cleared"}).status_code == 404
    assert other.post(f"{url}/timeline", json={"text": "x", "day": day(0)}).status_code == 404
    assert other.patch(moment, json={"text": "x"}).status_code == 404
    assert other.delete(moment).status_code == 404


def test_the_spreadsheet_is_safe_to_open(me):  # noqa: F811
    add(me, '=HYPERLINK("x")', role="SDE", stage="applied", source="off_campus")
    response = me.get("/api/jobs/export")
    assert "hisaab-jobs.csv" in response.headers["content-disposition"]
    row = next(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert row["Company"].startswith("'=") and row["Applied through"] == "off campus"
    assert (row["Stage"], row["Applied on"]) == ("Applied", day(0))


def test_reminders(run):  # noqa: F811
    async def scenario(tasks, pusher):
        store = JobStore(tasks._session)
        event = {"event_kind": "interview", "event_date": "2027-01-05", "event_time": "14:30"}
        due = await store.add(
            "me",
            JobChange(company="Infosys", role="SDE", remind_kind="interview", **event, **local(0)),
        )
        await store.add("me", JobChange(company="Later", **local(5)))
        await store.add("me", JobChange(company="Past", **local(-30)))
        ended = await store.add("me", JobChange(company="Ended", **local(0)))
        await store.change("me", ended.id, JobChange(stage="rejected"))
        applied = JobChange(company="Zoho", stage="applied", remind_kind="deadline", **local(0))
        await store.add("me", applied)
        await asyncio.gather(*(send_reminders(store, pusher) for _ in range(3)))
        await send_reminders(store, pusher)
        text = "Interview on Tue 5 Jan at 2:30 PM"
        assert pusher.sent == [("Infosys: SDE", text, f"/#jobs/{due.id}")]

        # One that couldn't be sent is tried again.
        pusher.works = False
        await store.add("me", JobChange(company="TCS", remind_kind="follow_up", **local(0)))
        await send_reminders(store, pusher)
        pusher.works = True
        await send_reminders(store, pusher)
        await send_reminders(store, pusher)
        assert pusher.sent[1:] == [("TCS", "Time to follow up", pusher.sent[1][2])] * 2

        # Ending it keeps what was set, for when that was a mistake.
        await store.finish_event("me", due.id, Outcome(result="failed"))
        [job, *_] = await store.all("me")
        assert job.stage == "rejected" and job.remind_kind == "interview"

    run(scenario)
