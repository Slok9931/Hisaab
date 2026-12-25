from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import app_icon


def test_manifest_follows_the_theme(tmp_path):
    (tmp_path / "icons").mkdir()
    (tmp_path / "manifest.webmanifest").write_text('{"name": "usual"}')
    (tmp_path / "icons" / "nord.webmanifest").write_text('{"name": "nord"}')
    app = FastAPI()
    app.include_router(app_icon.router(tmp_path))

    def name(theme=None):
        headers = {"Cookie": f"{app_icon.COOKIE}={theme}"} if theme is not None else {}
        response = TestClient(app).get("/manifest.webmanifest", headers=headers)
        assert response.headers["content-type"] == "application/manifest+json"
        assert response.headers["cache-control"] == "no-cache"
        return response.json()["name"]

    assert name() == name("") == name("unknown") == name("../manifest") == "usual"
    assert name("nord") == "nord"
