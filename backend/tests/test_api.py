from datetime import UTC, datetime

import pytest
from fastapi.responses import RedirectResponse
from fastapi.testclient import TestClient

from app.chat import get_gateway
from app.config import Settings
from app.main import create_app
from app.messages import Media, Message

HEADERS = {"X-Requested-With": "hisaab"}


class FakeGateway:
    def __init__(self):
        self.sent = []
        self.photo = b""
        self.file = Media(key="1", kind="video", name="a.mp4", mime="video/mp4", size=10)

    async def history(self, limit, before=None):
        return [], False

    async def send(self, text, reply_to=None):
        self.sent.append(text)
        return Message(id=1, outgoing=True, text=text, sent_at=datetime.now(UTC), reply_to=reply_to)

    async def send_file(self, file, size, name, mode, caption, reply_to):
        self.sent.append((file.read(), size, name, mode, caption, reply_to))
        return Message(id=2, outgoing=True, text=caption, sent_at=datetime.now(UTC))

    async def avatar(self):
        if not self.photo:
            raise LookupError("The bot has no profile photo")
        return self.photo

    async def media(self, message_id):
        return self.file, None

    async def stream(self, raw, start, length):
        yield b"0123456789"[start : start + length]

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


def test_reply_and_upload(client, app):
    sign_in(client)
    reply = client.post("/api/chat/messages", json={"text": "hi", "reply_to": 7}, headers=HEADERS)
    assert reply.json()["reply_to"] == 7

    upload = client.post(
        "/api/chat/files",
        files={"file": ("../bill.pdf", b"pdf")},
        data={"caption": " lunch ", "mode": "file", "reply_to": "7"},
        headers=HEADERS,
    )
    assert upload.status_code == 201
    assert app.state.fake.sent[-1] == (b"pdf", 3, ".._bill.pdf", "file", "lunch", 7)


def test_upload_is_protected_and_validated(client, app, monkeypatch):
    files = {"file": ("a.txt", b"hello")}
    assert client.post("/api/chat/files", files=files, headers=HEADERS).status_code == 401
    sign_in(client)
    assert client.post("/api/chat/files", files=files).status_code == 403

    def upload(**kwargs):
        return client.post("/api/chat/files", headers=HEADERS, **kwargs).status_code

    assert upload(files={"file": ("a.txt", b"")}) == 422
    assert upload(files=files, data={"mode": "nope"}) == 422
    assert upload(files=files, data={"caption": "x" * 1025}) == 422
    monkeypatch.setattr("app.chat.MAX_FILE_BYTES", -64 * 1024)
    assert upload(files=files) == 413
    assert app.state.fake.sent == []


@pytest.mark.parametrize(
    ("header", "status", "body", "content_range"),
    [
        (None, 200, b"0123456789", None),
        ("bytes=2-4", 206, b"234", "bytes 2-4/10"),
        ("bytes=7-", 206, b"789", "bytes 7-9/10"),
        ("bytes=-3", 206, b"789", "bytes 7-9/10"),
        ("bytes=10-", 416, None, "bytes */10"),
    ],
)
def test_media_ranges(client, header, status, body, content_range):
    sign_in(client)
    headers = {"Range": header} if header else {}
    response = client.get("/api/chat/messages/5/media", headers=headers)
    assert response.status_code == status
    assert response.headers.get("content-range") == content_range
    if body:
        assert response.content == body


def test_unsafe_files_are_only_downloaded(client, app):
    app.state.fake.file = Media(key="1", kind="file", name="x.html", mime="text/html", size=10)
    assert client.get("/api/chat/messages/5/media").status_code == 401
    sign_in(client)
    response = client.get("/api/chat/messages/5/media")
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"].startswith("attachment")
    assert response.headers["x-content-type-options"] == "nosniff"


def test_bot_photo(client, app):
    assert client.get("/api/chat/avatar").status_code == 401
    sign_in(client)
    assert client.get("/api/chat/avatar").status_code == 404
    app.state.fake.photo = b"\xff\xd8jpeg"
    response = client.get("/api/chat/avatar")
    assert response.content == b"\xff\xd8jpeg"
    assert response.headers["content-type"] == "image/jpeg"
