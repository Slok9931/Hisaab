import sqlite3
from datetime import UTC, date, datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from telethon import errors, types

from app import connections as module
from app.accounts import Base
from app.telegram import TelegramGateway
from tests.conftest import HEADERS, FakeGoogle, sign_in

HASH = "0123456789abcdef0123456789abcdef"
START = {"api_id": 123, "api_hash": HASH, "phone": "+91 98765-43210"}


class FakeClient:
    """Stands in for Telegram. The code is 11111, and api_id 456 also needs a password."""

    ended = []
    lost = False  # whether Telegram can't find the bot

    def __init__(self, credentials):
        self.credentials = credentials
        self.session = SimpleNamespace(save=lambda: f"session-of-{credentials.api_id}")

    async def connect(self):
        pass

    async def disconnect(self):
        pass

    async def is_user_authorized(self):
        return True

    async def send_code_request(self, phone):
        assert phone == "+919876543210"
        return SimpleNamespace(phone_code_hash="h", type=types.auth.SentCodeTypeApp(5))

    async def sign_in(self, phone=None, code=None, phone_code_hash=None, password=None):
        if password == "wrong":
            raise errors.PasswordHashInvalidError(None)
        if code and code != "11111":
            raise errors.PhoneCodeInvalidError(None)
        if code and self.credentials.api_id == 456:
            raise errors.SessionPasswordNeededError(None)

    async def get_entity(self, username):
        assert username == "instinct_telegram_bot"
        if self.lost:
            raise ValueError
        return types.User(id=1, bot=True, first_name="Instinct")

    async def log_out(self):
        self.ended.append(self.credentials.session)
        return True


@pytest.fixture
def site(app, monkeypatch):
    """The real app, with only Telegram's own servers replaced."""
    app.dependency_overrides.clear()
    monkeypatch.setattr(module, "make_client", FakeClient)
    monkeypatch.setattr(FakeClient, "ended", [])
    with TestClient(app):
        yield app


def person(site, email):
    """A separate browser, signed in with Google."""
    client = TestClient(site, headers=HEADERS)
    site.state.oauth.google = FakeGoogle()
    site.state.oauth.google.email = email
    sign_in(client)
    return client


def post(client, step, **body):
    return client.post(f"/api/telegram/{step}", json=body)


def step(client):
    return client.get("/api/telegram/status").json()["step"]


def connect(client, api_id=123):
    assert post(client, "start", **START | {"api_id": api_id}).json()["step"] == "code"
    assert post(client, "code", code="111 11").json()["step"] == "ready"


def test_connecting_needs_sign_in_and_app_header(site):
    stranger = TestClient(site)
    assert stranger.get("/api/telegram/status").status_code == 401
    assert stranger.post("/api/telegram/start", json=START, headers=HEADERS).status_code == 401
    me = person(site, "me@example.com")
    forged = me.post("/api/telegram/start", json=START, headers={"X-Requested-With": ""})
    assert forged.status_code == 403
    assert step(me) == "credentials"


def test_connect_then_disconnect(site):
    me = person(site, "me@example.com")
    assert me.get("/api/chat/messages").status_code == 409
    connect(me)
    status = me.get("/api/telegram/status").json()
    assert (status["bot_name"], status["bot_username"]) == ("Instinct", "instinct_telegram_bot")
    assert me.delete("/api/telegram").json() == {"session_ended": True}
    assert FakeClient.ended == ["session-of-123"]
    assert step(me) == "credentials"


def test_wrong_code_and_password_can_be_retried(site):
    me = person(site, "me@example.com")
    post(me, "start", **START | {"api_id": 456})
    assert post(me, "code", code="2").status_code == 400
    assert step(me) == "code"
    assert post(me, "code", code="11111").json()["step"] == "password"
    wrong = post(me, "password", password="wrong")
    assert wrong.status_code == 400
    assert wrong.json()["detail"] == "That password isn't right. Try again"
    assert post(me, "password", password="right").json()["step"] == "ready"


def test_the_chat_can_be_opened_again_if_telegram_does_not_find_the_bot(site, monkeypatch):
    me = person(site, "me@example.com")
    monkeypatch.setattr(FakeClient, "lost", True)
    post(me, "start", **START)
    assert post(me, "code", code="11111").json()["step"] == "bot"  # Signed in all the same.
    assert post(me, "bot").status_code == 404
    monkeypatch.setattr(FakeClient, "lost", False)
    assert post(me, "bot").json()["step"] == "ready"


def test_nobody_can_use_another_bot(site, tmp_path):
    me = person(site, "me@example.com")
    connect(me)
    status = post(me, "bot", username="another_bot").json()
    assert status["bot_username"] == "instinct_telegram_bot"
    # Someone who chose another one when that was possible
    with sqlite3.connect(tmp_path / "test.db") as db:
        db.execute("UPDATE telegram_accounts SET bot_username = 'another_bot'")
    assert step(me) == "bot"
    assert me.get("/api/chat/messages").status_code == 409
    assert post(me, "bot").json()["step"] == "ready"


def test_people_never_share_a_connection(site, monkeypatch):
    async def history(self, limit, before=None):
        raise LookupError(self._credentials.session)

    monkeypatch.setattr(TelegramGateway, "history", history)
    first, second = person(site, "a@example.com"), person(site, "b@example.com")
    connect(first, 111)
    assert second.get("/api/chat/messages").status_code == 409
    assert post(second, "code", code="11111").status_code == 400
    connect(second, 222)
    for _ in range(2):
        assert first.get("/api/chat/messages").json()["detail"] == "session-of-111"
        assert second.get("/api/chat/messages").json()["detail"] == "session-of-222"
    second.delete("/api/telegram")
    assert step(first) == "ready"


def test_credentials_are_encrypted_and_bound_to_their_owner(site, tmp_path):
    first, second = person(site, "a@example.com"), person(site, "b@example.com")
    connect(first, 111)
    connect(second, 222)
    stored = (tmp_path / "test.db").read_bytes()
    assert b"session-of" not in stored and HASH.encode() not in stored

    with sqlite3.connect(tmp_path / "test.db") as db:
        db.execute(
            "UPDATE telegram_accounts SET credentials = (SELECT credentials FROM telegram_accounts"
            " WHERE user_id = 'id-a@example.com') WHERE user_id = 'id-b@example.com'"
        )
    assert step(second) == "credentials"


def test_revoked_session_asks_to_reconnect(site, monkeypatch):
    async def history(self, limit, before=None):
        raise errors.AuthKeyUnregisteredError(None)

    monkeypatch.setattr(TelegramGateway, "history", history)
    me = person(site, "me@example.com")
    connect(me)
    assert me.get("/api/chat/messages").status_code == 409
    assert site.state.connections._gateways == {}


def test_code_requests_are_limited(site):
    me = person(site, "me@example.com")
    codes = [post(me, "start", **START).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    assert post(person(site, "b@example.com"), "start", **START).status_code == 200


@pytest.mark.parametrize(
    "change", [{"api_id": 0}, {"api_hash": "short"}, {"phone": "9876543210"}, {"phone": "+91abc"}]
)
def test_invalid_details_are_rejected(site, change):
    assert post(person(site, "me@example.com"), "start", **START | change).status_code == 422


def test_deleting_an_account_leaves_nothing(site):
    me, other = person(site, "me@example.com"), person(site, "other@example.com")
    for client in (me, other):
        client.post("/api/telegram/start", json=START)
        client.post("/api/telegram/code", json={"code": "11111"})
    ids = [client.get("/api/auth/me").json()["id"] for client in (me, other)]
    assert ids[0] != ids[1]
    values = {object: [], str: "x", int: 1, float: 1.0, bool: True}
    values |= {date: date(2026, 1, 1), datetime: datetime(2026, 1, 1, tzinfo=UTC)}
    sessions = site.state.store.sessions

    async def fill():
        async with sessions.begin() as session:
            for table in Base.metadata.sorted_tables:
                for user_id in ids:
                    if await session.scalar(select(table).where(table.c.user_id == user_id)):
                        continue
                    row = {
                        c.name: values[c.type.python_type] for c in table.columns if not c.nullable
                    }
                    row |= {c.name: user_id for c in table.primary_key if c.type.python_type is str}
                    await session.execute(table.insert().values(row | {"user_id": user_id}))

    async def count(user_id):
        async with sessions() as session:
            return {
                table.name: await session.scalar(
                    select(func.count()).select_from(table).where(table.c.user_id == user_id)
                )
                for table in Base.metadata.sorted_tables
            }

    with TestClient(site, headers=HEADERS) as running:
        running.portal.call(fill)
        assert all(running.portal.call(count, ids[0]).values())
        before = running.portal.call(count, ids[1])
        assert me.delete("/api/auth/account", headers={"x-requested-with": ""}).status_code == 403
        assert me.delete("/api/auth/account").json() == {"session_ended": True}
        assert not any(running.portal.call(count, ids[0]).values())
        assert running.portal.call(count, ids[1]) == before and all(before.values())
    assert FakeClient.ended == ["session-of-123"]
    assert me.get("/api/auth/me").status_code == 401
    assert other.get("/api/auth/me").status_code == 200
