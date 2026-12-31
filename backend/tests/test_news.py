import re
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient

import app.news as module
from app.failures import TelegramDisconnected
from app.news import read_stories
from tests.conftest import FakeGateway
from tests.test_tasks import me, person  # noqa: F401


@pytest.fixture
def sent(app, monkeypatch):
    """The notifications that were sent."""
    items = []

    async def send(user_id, title, body, tag, url="/#chat", **details):
        items.append((title, body, url))
        return 1

    monkeypatch.setattr(app.state.pusher, "send", send)
    return items


@pytest.fixture
def bot(app, client, me):  # noqa: F811
    """Writes a message in the chat, as Hisaab hears it."""

    def write(text, sent_at=None):
        add = app.state.news.add_from_chat
        client.portal.call(add, "id-me@example.com", text, sent_at or datetime.now(UTC))

    return write


STORY = """#news
Title:  RBI cuts  rates
What happened: The repo rate is 5.25% now.
Why it matters: Loans get cheaper.
Source: Mint
Link: https://livemint.com/rbi
Importance: Urgent
Topic: Economy
Date: 2026-12-24T09:30:00+05:30"""


def test_a_bot_adds_a_story_once_and_notifies(me, bot, sent):  # noqa: F811
    bot(STORY)
    bot(STORY)
    (story,) = me.get("/api/news").json()
    assert story | {"id": "", "added_at": None} == {
        "id": "",
        "title": "RBI cuts rates",
        "what": "The repo rate is 5.25% now.",
        "why": "Loans get cheaper.",
        "source": "Mint",
        "url": "https://livemint.com/rbi",
        "topic": "Economy",
        "importance": "high",
        "day": "2026-12-24",
        "added_at": None,
        "seen_at": None,
        "saved": False,
    }
    address = f"/#news/{story['id']}"
    assert sent == [("Important: RBI cuts rates", "The repo rate is 5.25% now.", address)]


def test_seen_saved_and_deleted(app, me, bot, sent):  # noqa: F811
    for number in range(3):
        bot(f"#news Story {number}\nIt happened")
    ids = [story["id"] for story in me.get("/api/news").json()]
    other = person(app, "other@example.com")
    assert TestClient(app).get("/api/news").status_code == 401
    assert other.get("/api/news").json() == []
    assert other.patch(f"/api/news/{ids[0]}", json={"seen": True}).status_code == 404
    assert other.delete(f"/api/news/{ids[0]}").status_code == 404
    other.post("/api/news/seen", json={"ids": ids})
    assert me.get("/api/news/unseen").json() == {"count": 3}

    seen = me.patch(f"/api/news/{ids[0]}", json={"seen": True, "saved": True}).json()
    assert seen["seen_at"] and seen["saved"]
    assert me.patch(f"/api/news/{ids[0]}", json={"seen": True}).json() == seen
    assert me.get("/api/news/unseen").json() == {"count": 2}
    assert me.patch(f"/api/news/{ids[0]}", json={"seen": False}).json()["seen_at"] is None
    assert me.post("/api/news/seen", json={"ids": ids}).status_code == 204
    assert me.get("/api/news/unseen").json() == {"count": 0}
    assert me.delete(f"/api/news/{ids[1]}").status_code == 204
    assert len(me.get("/api/news").json()) == 2
    other_site = {"X-Requested-With": ""}
    assert me.post("/api/news/seen", json={"ids": []}, headers=other_site).status_code == 403


def test_old_stories_make_room_but_not_saved_ones(me, bot, sent, monkeypatch):  # noqa: F811
    monkeypatch.setattr(module, "MAX_STORIES", 2)
    bot("#news First\nIt happened")
    (first,) = [story["id"] for story in me.get("/api/news").json()]
    me.patch(f"/api/news/{first}", json={"saved": True})
    for title in ("Second", "Third"):
        bot(f"#news {title}\nIt happened")
    assert [s["title"] for s in me.get("/api/news").json()] == ["Third", "First"]


def test_too_many_in_an_hour(bot, sent, monkeypatch):
    monkeypatch.setattr(module, "MAX_AN_HOUR", 2)
    bot("\n".join(f"#news Story {number}\nIt happened" for number in range(3)))
    assert len(sent) == 2


def test_reads_stories_from_messages():
    full, short = read_stories(
        """Good morning! Two things today.

#news
**Title:** GATE 2027 dates are out
📌 What happened: Exams are on 6 and 7 February.
Papers are in two shifts.
Why it matters: You have six weeks left.
Source: IIT Madras – https://gate.iitm.ac.in/dates.
Importance: very important
Topic: Exams
Date: 2026-12-23

#News Chrome fixes a security hole
Update it today.
Link: https://example.com/a?b=c:d"""
    )
    assert full.model_dump(mode="json") == {
        "title": "GATE 2027 dates are out",
        "what_happened": "Exams are on 6 and 7 February.\nPapers are in two shifts.",
        "why_it_matters": "You have six weeks left.",
        "source": "IIT Madras",
        "url": "https://gate.iitm.ac.in/dates",
        "topic": "Exams",
        "importance": "high",
        "date": "2026-12-23",
    }
    assert (short.title, short.what_happened, short.url) == (
        "Chrome fixes a security hole", "Update it today.", "https://example.com/a?b=c:d",
    )  # fmt: skip


@pytest.mark.parametrize(
    "text",
    [
        "",
        "Did you see the #news today?\nIt was good",
        "#news",
        "#newsletter\nSomething else",
        "#news\nTitle: <the headline>\nWhat happened: <one or two sentences>",
        "Sure, I'll start each one with #news and a title.",
    ],
)
def test_other_messages_are_not_stories(text):
    assert read_stories(text) == []


def test_strange_values_in_messages_are_left_out():
    (story,) = read_stories(
        "#news\nTitle: Big day\nWhat happened: It is\nDate: tomorrow\nImportance: 9/10\n"
        f"Topic: {'x' * 60}\nURL: soon"
    )
    assert (story.date, story.importance, story.url) == (None, "medium", "")
    assert len(story.topic) == 40


def test_the_instructions_are_not_a_story():
    """And a bot that follows them is understood."""
    template = module.INSTRUCTIONS
    assert read_stories(template) == []
    filled = re.sub(r"<[^>]*>", "x", template).replace("Date: x", "Date: 2026-12-24")
    filled = filled.replace("Link: x", "Link: https://a.com")
    (story,) = read_stories(filled.replace("Importance: x", "Importance: low"))
    assert story.importance == "low" and story.url and story.date
    assert "x" == story.title == story.what_happened == story.why_it_matters == story.source


def test_day_is_optional(me, bot, sent):  # noqa: F811
    bot("#news Now\nIt happened")
    (story,) = me.get("/api/news").json()
    assert story["day"] is None
    age = datetime.now(UTC) - datetime.fromisoformat(story["added_at"])
    assert age < timedelta(minutes=1)


def test_the_bot_is_told_again_every_fortnight(app, client, bot, sent):  # noqa: F811
    news, who = app.state.news, "id-me@example.com"
    gateway = FakeGateway()
    working = [True]

    class Connections:
        async def gateway(self, user_id):
            if not working[0]:
                raise TelegramDisconnected
            return gateway

    def look():
        client.portal.call(module.ask_due, news, Connections())
        return gateway.sent.count(module.INSTRUCTIONS)

    def link(asked_at):
        async def save():
            async with news._session.begin() as session:
                await session.merge(module.NewsLinkRow(user_id=who, asked_at=asked_at))

        client.portal.call(save)

    now = datetime.now(UTC)
    link(None)
    bot(STORY)
    assert look() == 0  # It has only just started to send.
    link(now - timedelta(days=13))
    assert look() == 0
    link(now - timedelta(days=15))
    working[0] = False
    assert look() == 0
    working[0] = True
    assert look() == 0  # Tried again only after a while.
    link(now - timedelta(days=15))
    assert look() == 1
    assert look() == 1
