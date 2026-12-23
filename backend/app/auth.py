"""Google sign-in, limited to an allow list, with a signed session cookie."""

import logging

from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from app.config import Settings

logger = logging.getLogger(__name__)

GOOGLE_METADATA_URL = "https://accounts.google.com/.well-known/openid-configuration"


class User(BaseModel):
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
    # Checked on every request, so removing an email revokes access at once.
    if not data or data["email"] not in request.app.state.settings.allowed_email_set:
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
    if not info.get("email_verified") or email not in settings.allowed_email_set:
        return RedirectResponse(f"{settings.public_url}/?error=not_allowed")

    request.session["user"] = User(
        email=email, name=info.get("name") or email, picture=info.get("picture")
    ).model_dump()
    return RedirectResponse(f"{settings.public_url}/")


@router.get("/me")
async def me(user: User = Depends(current_user)) -> User:
    return user


@router.post("/logout", status_code=204, dependencies=[Depends(require_app_request)])
async def logout(request: Request) -> None:
    request.session.clear()
