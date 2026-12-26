"""Google sign-in for anyone, with a signed session cookie."""

import logging

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from app.accounts import AccountStore
from app.config import Settings

logger = logging.getLogger(__name__)

GOOGLE_METADATA_URL = "https://accounts.google.com/.well-known/openid-configuration"


class User(BaseModel):
    id: str  # Google's permanent account number; an email address can change hands
    email: str
    name: str
    picture: str | None = None


def build_oauth(settings: Settings) -> OAuth:
    oauth = OAuth()
    oauth.register(
        "google",
        server_metadata_url=GOOGLE_METADATA_URL,
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret.get_secret_value(),
        client_kwargs={"scope": "openid email profile", "code_challenge_method": "S256"},
    )
    return oauth


def current_user(request: Request) -> User:
    data = request.session.get("user")
    if not data or not data.get("id"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in")
    return User(**data)


def require_app_request(request: Request) -> None:
    """Blocks cross-site form posts: browsers need a CORS preflight to send this header."""
    if request.headers.get("x-requested-with") != "hisaab":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Request not allowed")


router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/login")
async def login(request: Request):
    redirect_uri = f"{request.app.state.settings.public_url}/api/auth/callback"
    return await request.app.state.oauth.google.authorize_redirect(request, redirect_uri)


@router.get("/callback")
async def callback(request: Request):
    settings: Settings = request.app.state.settings
    try:
        token = await request.app.state.oauth.google.authorize_access_token(request)
    except OAuthError as error:
        logger.warning("Google sign-in failed: %s", error.error)
        return RedirectResponse(f"{settings.public_url}/?error=oauth_failed")

    info = token.get("userinfo") or {}
    email = str(info.get("email", "")).lower()
    request.session.clear()
    if not info.get("sub") or not info.get("email_verified"):
        return RedirectResponse(f"{settings.public_url}/?error=not_verified")

    request.session["user"] = User(
        id=str(info["sub"]),
        email=email,
        name=info.get("name") or email,
        picture=info.get("picture"),
    ).model_dump()
    return RedirectResponse(f"{settings.public_url}/")


@router.get("/me")
async def me(user: User = Depends(current_user)) -> User:
    return user


class Leaving(BaseModel):
    device: str | None = Field(None, max_length=2000)  # the address of its notifications


async def forget_device(store: AccountStore, user_id: str, device: str) -> None:
    try:
        await store.remove_device(user_id, device)
    except Exception as error:  # The browser stops them by itself as well.
        logger.warning("Could not forget a device: %s", type(error).__name__)


@router.post("/logout", status_code=204, dependencies=[Depends(require_app_request)])
async def logout(request: Request, later: BackgroundTasks, body: Leaving | None = None) -> None:
    """Answers at once, as someone is waiting. The rest is done afterwards."""
    user = request.session.get("user")
    if user and user.get("id") and body and body.device:
        later.add_task(forget_device, request.app.state.store, user["id"], body.device)
    request.session.clear()


@router.post("/clear-cache", status_code=204, dependencies=[Depends(require_app_request)])
async def clear_cache(response: Response) -> None:
    """Photos and files are cached privately; don't leave them for the next person here.

    Apart from signing out, as browsers can take seconds for this and hold the answer back.
    """
    response.headers["Clear-Site-Data"] = '"cache"'


class Deleted(BaseModel):
    session_ended: bool  # Whether Telegram confirmed it.


@router.delete("/account", dependencies=[Depends(require_app_request)])
async def delete_account(request: Request, user: User = Depends(current_user)) -> Deleted:
    """Deletes everything about this person. Signing in again starts with an empty account."""
    ended = await request.app.state.connections.delete_everything(user.id)
    request.session.clear()
    return Deleted(session_ended=ended)
