from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from app import auth, chat
from app.config import Settings, get_settings
from app.telegram import TelegramGateway


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    gateway = TelegramGateway(settings)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        await gateway.close()

    app = FastAPI(
        title="Hisaab", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.state.settings = settings
    app.state.oauth = auth.build_oauth(settings)
    app.state.telegram = gateway
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.session_secret.get_secret_value(),
        session_cookie="hisaab_session",
        max_age=7 * 24 * 60 * 60,
        same_site="lax",
        https_only=settings.secure_cookies,
    )
    app.include_router(auth.router)
    app.include_router(chat.router)

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    # In production the built React app is served from the same origin.
    dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="web")

    return app
