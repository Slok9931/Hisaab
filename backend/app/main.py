import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from app import (
    api,
    app_icon,
    auth,
    chat,
    connect,
    expenses,
    fitness,
    habits,
    jobs,
    news,
    notes,
    push,
    reviews,
    tasks,
)
from app.accounts import AccountStore
from app.config import Settings, get_settings
from app.connections import Connections
from app.headers import SecurityHeaders

logger = logging.getLogger(__name__)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    store = AccountStore(settings)
    pusher = push.Pusher(store, settings)
    expense_store = expenses.ExpenseStore(store.sessions)
    review_store = reviews.ReviewStore(store.sessions, pusher, expense_store)
    news_store = news.NewsStore(store.sessions, pusher, (review_store,))
    connections = Connections(store, pusher, news_store)
    task_store = tasks.TaskStore(store.sessions)
    job_store = jobs.JobStore(store.sessions)
    habit_store = habits.HabitStore(store.sessions)

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        if settings.secure_cookies and settings.database.startswith("sqlite"):
            logger.warning("Using SQLite. Connections are lost on redeploy without a disk.")
        await store.open()
        tidying = asyncio.create_task(connections.tend_forever())
        reminding = [
            asyncio.create_task(tasks.remind_forever(task_store, pusher)),
            asyncio.create_task(jobs.remind_forever(job_store, pusher)),
            asyncio.create_task(habits.remind_forever(habit_store, pusher)),
            asyncio.create_task(reviews.ask_forever(review_store, connections)),
            asyncio.create_task(news.ask_forever(news_store, connections)),
        ]
        yield
        for loop in reminding:
            loop.cancel()
        tidying.cancel()
        await connections.close()
        await store.close()

    app = FastAPI(
        title="Hisaab", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.state.settings = settings
    app.state.tokens = api.TokenStore(store.sessions)
    app.state.oauth = auth.build_oauth(settings)
    app.state.connections = connections
    app.state.store = store
    app.state.pusher = pusher
    app.state.tasks = task_store
    app.state.expenses = expense_store
    app.state.reviews = review_store
    app.state.jobs = job_store
    app.state.habits = habit_store
    app.state.fitness = fitness.FitnessStore(store.sessions)
    app.state.news = news_store
    app.state.notes = notes.NoteStore(store.sessions)
    app.add_middleware(
        SessionMiddleware,
        secret_key=settings.session_secret.get_secret_value(),
        session_cookie="hisaab_session",
        max_age=7 * 24 * 60 * 60,
        same_site="lax",
        https_only=settings.secure_cookies,
    )
    app.add_middleware(SecurityHeaders, https=settings.secure_cookies)
    app.include_router(auth.router)
    app.include_router(api.settings_router)
    app.include_router(api.router)
    app.include_router(connect.router)
    app.include_router(chat.router)
    app.include_router(push.router)
    app.include_router(tasks.router)
    app.include_router(habits.router)
    app.include_router(expenses.router)
    app.include_router(fitness.router)
    app.include_router(jobs.router)
    app.include_router(news.router)
    app.include_router(notes.router)
    app.include_router(reviews.router)

    @app.get("/api/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    # In production the built React app is served from the same origin.
    dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if dist.is_dir():
        app.include_router(app_icon.router(dist))
        app.mount("/", StaticFiles(directory=dist, html=True), name="web")

    return app
