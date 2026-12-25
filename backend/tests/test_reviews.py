from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi import HTTPException

import app.reviews as module
from app.failures import TelegramDisconnected
from app.messages import SETUP, Message
from app.reviews import ask_due, latest_week, next_sunday, parts, question, read_note
from tests.test_news import sent  # noqa: F401
from tests.test_tasks import me, person  # noqa: F401

ZONE = "Asia/Kolkata"
ID = "id-me@example.com"
SUNDAY = datetime(2026, 12, 27, 2, tzinfo=UTC)  # 7:30 in India
WEEK = "2026-12-20"


@pytest.fixture
def clock(monkeypatch):
    """Sunday morning, unless it is changed."""

    class Clock(datetime):
        moment = SUNDAY

        @classmethod
        def now(cls, tz=None):
            return cls.moment.astimezone(tz)

    for name in ("reviews", "tasks", "jobs", "habits", "expenses"):
        monkeypatch.setattr(f"app.{name}.datetime", Clock)
    return Clock


def post(client, path, method="POST", **body):
    response = client.request(method, f"/api/{path}", json={"timezone": ZONE} | body)
    assert response.is_success, response.text
    return response.json() if response.content else None


def review(client, week=WEEK):
    response = client.get(f"/api/reviews/{week}", params={"timezone": ZONE})
    assert response.status_code == 200, response.text
    return response.json()


def test_which_week():
    assert latest_week(date(2026, 12, 27)) == date(2026, 12, 20)
    assert latest_week(date(2027, 1, 2)) == date(2026, 12, 20)
    assert latest_week(date(2026, 12, 26)) == date(2026, 12, 13)
    seven = datetime(2026, 12, 27, 1, 30, tzinfo=UTC)
    assert next_sunday(ZONE, seven - timedelta(seconds=1)) == seven
    assert next_sunday(ZONE, seven) == seven + timedelta(days=7)


def test_the_figures(me, clock):  # noqa: F811
    clock.moment = SUNDAY - timedelta(days=1)
    for amount, category, day in (
        (300, "food", "2026-12-20"),
        (200, "food", "2026-12-26"),
        (900, "fun", "2026-12-19"),
        (50, "fun", "2026-12-12"),
        (70, "other", "2026-12-27"),
    ):
        entry = {"kind": "expense", "amount": amount, "category": category, "day": day}
        post(me, "expenses/entries", **entry)
    post(me, "expenses/entries", kind="income", amount=5000, category="salary", day="2026-12-22")
    post(
        me, "expenses/entries", kind="expense", amount=99, category="bills", note="Phone",
        day="2026-11-30", repeat="monthly",
    )  # fmt: skip

    first = post(me, "jobs", company="Acme", stage="applied", applied_on=WEEK, portal="Naukri")
    second = post(
        me, "jobs", company="Zed", stage="applied", applied_on="2026-12-15", portal="naukri"
    )
    post(me, "jobs", company="Old", stage="rejected", applied_on="2026-12-01", source="campus")
    post(me, "jobs", company="Later", deadline="2026-12-30")
    post(me, f"jobs/{first['id']}", "PATCH", stage="interview", event_date="2026-12-29")
    post(me, f"jobs/{second['id']}", "PATCH", stage="rejected")

    daily = post(me, "habits", name="DSA")["id"]
    post(me, f"habits/{daily}/marks", "PUT", marks={"2026-12-01": 1, WEEK: 1, "2026-12-23": 1})
    gym = post(me, "habits", name="Gym", per_week=2)["id"]
    marks = {"2026-12-21": 1, "2026-12-22": 1, "2026-12-23": 1}
    post(me, f"habits/{gym}/marks", "PUT", marks=marks)
    post(me, "habits", name="Work", weekdays=[0, 6])  # begun on Saturday
    sunday = post(me, "habits", name="Call home", weekdays=[6])["id"]
    post(me, f"habits/{sunday}/marks", "PUT", marks={WEEK: 1})

    done = post(me, "tasks", title="Done")
    post(me, f"tasks/{done['id']}", "PATCH", done=True)
    post(me, "tasks", title="Late", due_date="2026-12-24")
    post(me, "tasks", title="Read", due_date="2026-12-28", repeat="daily")
    post(me, "tasks", title="Far", due_date="2027-01-03")

    clock.moment = SUNDAY
    found = review(me)
    assert (found["spent"], found["spent_before"]) == (500, 900)
    assert [(c["id"], c["amount"], c["before"]) for c in found["categories"]] == [
        ("food", 500, 0),
        ("fun", 0, 900),
    ]
    assert (found["applied"], found["applied_before"]) == (1, 1)
    assert [(a["company"], a["stage"]) for a in found["answers"]] == [
        ("Acme", "interview"),
        ("Zed", "rejected"),
    ]
    assert found["portals"] == [
        {"name": "Naukri", "sent": 2, "answered": 1, "rejected": 1},
        {"name": "On campus", "sent": 1, "answered": 0, "rejected": 1},
    ]
    assert [(h["name"], h["kept"], h["of"]) for h in found["habits"]] == [
        ("DSA", 2, 7),
        ("Gym", 2, 2),
        ("Call home", 1, 1),
    ]
    assert (found["tasks_done"], found["tasks_done_before"], found["tasks_late"]) == (1, 0, 1)
    assert [(a["title"], a["day"], a["times"]) for a in found["ahead"]] == [
        ("Read", "2026-12-28", 6),
        ("Acme", "2026-12-29", 1),
        ("Later", "2026-12-30", 1),
        ("Phone", "2026-12-30", 1),
    ]
    earlier = review(me, "2026-12-13")
    assert (earlier["spent"], earlier["ahead"], earlier["tasks_late"]) == (900, [], 0)


def test_weeks_that_can_be_asked_for(app, client, me, clock):  # noqa: F811
    for week in ("2026-12-27", "2026-12-21", "2025-01-05", "x"):
        answer = me.get(f"/api/reviews/{week}", params={"timezone": ZONE})
        assert answer.status_code == 422, week
    assert me.get(f"/api/reviews/{WEEK}", params={"timezone": "Mars"}).status_code == 422
    body = {"timezone": ZONE, "on": True}
    refused = me.put("/api/reviews/automatic", json=body, headers={"X-Requested-With": ""})
    assert refused.status_code == 403


def ask(app, client, week=WEEK):
    client.portal.call(app.state.reviews.ask, ID, date.fromisoformat(week), ZONE, app.state.fake)


def tell(app, client, text, user=ID):
    client.portal.call(app.state.reviews.add_from_chat, user, text, SUNDAY)


def test_the_bot_is_asked_and_answers(app, client, me, clock, sent):  # noqa: F811
    post(me, "expenses/entries", kind="expense", amount=30000, category="food", day=WEEK)
    assert review(me)["note"] is None
    ask(app, client)
    (text,) = app.state.fake.sent
    assert text.startswith(SETUP) and f"#review {WEEK}\n" in text
    assert "from Sunday 20 December to Saturday 26 December 2026" in text
    assert "Spent: INR 300, the week before INR 0" in text
    assert review(me)["asked_at"]

    tell(app, client, f"#review {WEEK}\nStop applying through Naukri.")
    assert review(me)["note"]["text"] == "Stop applying through Naukri."
    assert sent == [("Your week in review", "Stop applying through Naukri.", "/#dashboard")]
    other = person(app, "other@example.com")
    assert review(other)["note"] is None

    # Without the week, it is about the one that was asked for last.
    clock.moment = SUNDAY + timedelta(minutes=5)
    ask(app, client, "2026-12-13")
    tell(app, client, "#review\nA quiet one.")
    assert review(me, "2026-12-13")["note"]["text"] == "A quiet one."
    tell(app, client, "#review 1999-01-04\nBetter.", "id-other@example.com")
    assert review(other)["note"]["text"] == "Better."


def test_not_asked_if_it_could_not_be_sent(app, client, me, clock, monkeypatch):  # noqa: F811
    async def broken(text):
        raise OSError

    monkeypatch.setattr(app.state.fake, "send", broken)
    with pytest.raises(HTTPException) as failure:
        ask(app, client)
    assert failure.value.status_code == 502
    assert review(me)["asked_at"] is None


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("#review 2026-12-21\nGood week.\nKeep on.", (date(2026, 12, 20), "Good week.\nKeep on.")),
        ("Here you go!\n\n**#Review 2026-12-23**\nGood.", (date(2026, 12, 20), "Good.")),
        ("#review: Good week", (None, "Good week")),
        ("#review 2026-13-45\nGood", (None, "Good")),
        ("#review 2026-12-21\nGood\n#news\nTitle: x", (date(2026, 12, 20), "Good")),
        ("#review 2026-12-21\n<your note, as plain text>", None),
        ("#review 2026-12-21\nHeadline: <the week in one sentence>\nWent well: <x>", None),
        ("#review 2026-12-21", None),
        ("#reviews are nice", None),
        ("My #review is this", None),
    ],
)
def test_reading_a_note(text, expected):
    assert read_note(text) == expected


FULL = """Headline: Good habits, wrong portal
**Went well:** DSA on five days.
Slipped: The gym,
after Thursday.

Next week:
- Stop applying through Naukri
2. Gym before class"""


def test_the_parts_of_a_note():
    assert parts(FULL).model_dump() == {
        "headline": "Good habits, wrong portal",
        "well": "DSA on five days.",
        "slipped": "The gym, after Thursday.",
        "next": ["Stop applying through Naukri", "Gym before class"],
        "text": "",
    }
    short = parts("A quiet week.\n\nRest: it helps.\nNext week: Apply twice")
    assert (short.text, short.next) == ("A quiet week.\n\nRest: it helps.", ["Apply twice"])


def test_the_notification_has_the_headline(app, client, me, sent):  # noqa: F811
    tell(app, client, f"#review {WEEK}\n{FULL}")
    assert [body for _, body, _ in sent] == ["Good habits, wrong portal"]


def test_a_note_from_when_weeks_began_on_monday(app, client, me, clock):  # noqa: F811
    async def add():
        async with app.state.reviews._session.begin() as session:
            session.add(module.ReviewRow(user_id=ID, week=date(2026, 12, 21), note="An old one."))

    client.portal.call(add)
    assert review(me)["note"]["text"] == "An old one."
    tell(app, client, f"#review {WEEK}\nA new one.")
    assert review(me)["note"]["text"] == "A new one."


def test_a_note_is_read_from_the_chat(app, client, me, sent):  # noqa: F811
    class Chat:
        texts = ["Hello"]

        async def history(self, limit):
            return [
                Message(id=n, outgoing=False, text=t, sent_at=SUNDAY)
                for n, t in enumerate(self.texts, 1)
            ], False

    news, chat = app.state.news, Chat()
    client.portal.call(news.read_chat, ID, chat)
    chat.texts = ["Hello", f"#review {WEEK}\nGood week.", "#news Rates fall\nBy a little."]
    client.portal.call(news.read_chat, ID, chat)
    client.portal.call(news.read_chat, ID, chat)
    assert [title for title, _, _ in sent] == ["Your week in review", "Rates fall"]
    assert news.reads(chat.texts[1]) and news.reads(chat.texts[2]) and not news.reads("Hello")


def test_a_long_week_still_fits_in_a_message(me, client, app, clock):  # noqa: F811
    for n in range(12):
        name = f"{n} " + "😀" * 70
        post(me, "habits", name=name)
        post(me, "jobs", company=name, deadline="2026-12-30", portal=name, applied_on=WEEK)
    found = client.portal.call(app.state.reviews.figures, ID, date(2026, 12, 20), ZONE)
    text = question(date(2026, 12, 20), found)
    assert 3500 < len(text.encode("utf-16-le")) // 2 <= module.MAX_MESSAGE


class Connections:
    def __init__(self, gateway, problem=None):
        self.fake, self.problem, self.asked = gateway, problem, 0

    async def gateway(self, user_id):
        self.asked += 1
        if self.problem:
            raise self.problem
        return self.fake


def test_every_sunday(app, client, me, clock):  # noqa: F811
    connections = Connections(app.state.fake)

    def look(at):
        clock.moment = at
        client.portal.call(ask_due, app.state.reviews, connections)
        return len(app.state.fake.sent)

    clock.moment = SUNDAY - timedelta(days=2)
    look(SUNDAY - timedelta(days=2))
    post(me, "reviews/automatic", "PUT", on=True)
    assert review(me, "2026-12-13")["automatic"]
    post(me, "expenses/entries", kind="expense", amount=30000, category="food", day=WEEK)
    assert look(SUNDAY - timedelta(hours=1)) == 0
    assert look(SUNDAY) == 1
    assert look(SUNDAY + timedelta(minutes=1)) == 1
    # Nothing was recorded in the week after that.
    assert look(SUNDAY + timedelta(days=7)) == 1
    post(me, "expenses/entries", kind="expense", amount=100, category="food", day="2027-01-06")
    # The server was down until Tuesday.
    assert look(SUNDAY + timedelta(days=16)) == 1
    post(me, "reviews/automatic", "PUT", on=False)
    post(me, "expenses/entries", kind="expense", amount=100, category="food", day="2027-01-13")
    assert look(SUNDAY + timedelta(days=21)) == 1


def test_tries_again_when_telegram_is_busy(app, client, me, clock):  # noqa: F811
    clock.moment = SUNDAY - timedelta(days=2)
    post(me, "reviews/automatic", "PUT", on=True)
    post(me, "expenses/entries", kind="expense", amount=30000, category="food", day=WEEK)
    connections = Connections(app.state.fake, HTTPException(503, "Busy"))
    for minutes, asked in ((0, 1), (5, 1), (11, 2)):
        clock.moment = SUNDAY + timedelta(minutes=minutes)
        client.portal.call(ask_due, app.state.reviews, connections)
        assert connections.asked == asked
    connections.problem = TelegramDisconnected()
    for minutes in (22, 40):
        clock.moment = SUNDAY + timedelta(minutes=minutes)
        client.portal.call(ask_due, app.state.reviews, connections)
        assert connections.asked == 3
