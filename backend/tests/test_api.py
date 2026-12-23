from datetime import UTC, datetime

import pytest
from fastapi.responses import RedirectResponse
from fastapi.testclient import TestClient

from app.chat import get_gateway
from app.config import Settings
from app.main import create_app
from app.telegram import Message

HEADERS = {"X-Requested-With": "hisaab"}


class FakeGateway:
    def __init__(self):
        self.sent = []

    async def history(self, limit, before=None):
        return [], False

    async def send(self, text):
        self.sent.append(text)
        return Message(id=1, outgoing=True, text=text, sent_at=datetime.now(UTC))

    async def press(self, message_id, row, column):
        raise LookupError("That button is no longer available")


class FakeGoogle:
    email = "me@example.com"

    async def authorize_redirect(self, request, redirect_uri):
        return RedirectResponse(redirect_uri)

    async def authorize_access_token(self, request):
        return {"userinfo": {"email": self.email, "email_verified": True, "name": "Me"}}


@pytest.fixture
def app():
    settings = Settings(
        _env_file=None,
        public_url="http://testserver",
        session_secret="x" * 40,
        google_client_id="id",
        google_client_secret="secret",
        allowed_emails="me@example.com",
        telegram_api_id=1,
        telegram_api_hash="hash",
        telegram_session="",
        telegram_bot_username="instinct_test_bot",
    )
    app = create_app(settings)
    app.state.oauth.google = FakeGoogle()
    gateway = FakeGateway()
    app.dependency_overrides[get_gateway] = lambda: gateway
    app.state.fake = gateway
    return app


@pytest.fixture
def client(app):
    return TestClient(app)


def sign_in(client):
    client.get("/api/auth/callback", follow_redirects=False)


def test_chat_requires_sign_in(client):
    assert client.get("/api/chat/messages").status_code == 401
    assert (
        client.post("/api/chat/messages", json={"text": "hi"}, headers=HEADERS).status_code == 401
    )


def test_allowed_user_can_chat(client, app):
    sign_in(client)
    assert client.get("/api/auth/me").json()["email"] == "me@example.com"
    reply = client.post("/api/chat/messages", json={"text": "  hi  "}, headers=HEADERS)
    assert reply.status_code == 201
    assert app.state.fake.sent == ["hi"]
    assert client.get("/api/chat/messages").json() == {"messages": [], "has_more": False}


def test_other_google_accounts_are_rejected(client, app):
    app.state.oauth.google.email = "stranger@example.com"
    response = client.get("/api/auth/callback", follow_redirects=False)
    assert response.headers["location"].endswith("?error=not_allowed")
    assert client.get("/api/auth/me").status_code == 401


def test_send_is_protected_and_validated(client, app):
    sign_in(client)
    assert client.post("/api/chat/messages", json={"text": "hi"}).status_code == 403
    blank = client.post("/api/chat/messages", json={"text": "   "}, headers=HEADERS)
    assert blank.status_code == 422
    assert app.state.fake.sent == []


def test_missing_button_and_logout(client):
    sign_in(client)
    press = client.post("/api/chat/messages/5/press", json={"row": 0, "column": 0}, headers=HEADERS)
    assert press.status_code == 404
    assert client.post("/api/auth/logout", headers=HEADERS).status_code == 204
    assert client.get("/api/auth/me").status_code == 401
