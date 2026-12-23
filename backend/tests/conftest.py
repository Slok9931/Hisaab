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
    verified = True

    async def authorize_redirect(self, request, redirect_uri):
        return RedirectResponse(redirect_uri)

    async def authorize_access_token(self, request):
        return {
            "userinfo": {
                "sub": f"id-{self.email}",
                "email": self.email,
                "email_verified": self.verified,
                "name": "Me",
            }
        }


@pytest.fixture
def app(tmp_path):
    settings = Settings(
        _env_file=None,
        public_url="http://testserver",
        session_secret="x" * 40,
        google_client_id="id",
        google_client_secret="secret",
        encryption_key="k" * 40,
        database_url=f"sqlite+aiosqlite:///{tmp_path}/test.db",
    )
    app = create_app(settings)
    app.state.oauth.google = FakeGoogle()
    gateway = FakeGateway()
    app.dependency_overrides[get_gateway] = lambda: gateway
    app.state.fake = gateway
    return app


@pytest.fixture
def client(app):
    with TestClient(app) as client:
        yield client


def sign_in(client):
    client.get("/api/auth/callback", follow_redirects=False)
