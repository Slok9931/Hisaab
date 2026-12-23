from pathlib import Path

from fastapi import FastAPI
from starlette.middleware.sessions import SessionMiddleware

from app import auth
from app.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    app = FastAPI(title="Hisaab", docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.oauth = auth.build_oauth(settings)
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.session_secret.get_secret_value(),
        session_cookie="hisaab_session",
        max_age=7 * 24 * 60 * 60,
        same_site="lax",
        https_only=settings.secure_cookies,
    )
    app.include_router(auth.router)

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app
