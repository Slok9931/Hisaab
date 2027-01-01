import pytest

from app.messages import Media
from tests.conftest import HEADERS, sign_in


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


def test_any_verified_google_account_can_sign_in(client, app):
    app.state.oauth.google.email = "stranger@example.com"
    sign_in(client)
    assert client.get("/api/auth/me").json()["id"] == "id-stranger@example.com"


def test_unverified_google_accounts_are_rejected(client, app):
    app.state.oauth.google.verified = False
    response = client.get("/api/auth/callback", follow_redirects=False)
    assert response.headers["location"].endswith("?error=not_verified")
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
        data={"caption": " lunch\r\n240 ", "mode": "file", "reply_to": "7"},
        headers=HEADERS,
    )
    assert upload.status_code == 201
    assert app.state.fake.sent[-1] == (b"pdf", 3, ".._bill.pdf", "file", "lunch\n240", 7)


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


def test_browser_protections(client):
    page = client.get("/api/health").headers
    assert "frame-ancestors 'none'" in page["content-security-policy"]
    assert page["x-frame-options"] == "DENY"
    assert "strict-transport-security" not in page  # only when served over https
    sign_in(client)
    file = client.get("/api/chat/messages/5/media").headers
    assert file["content-security-policy"] == "default-src 'none'; sandbox"
