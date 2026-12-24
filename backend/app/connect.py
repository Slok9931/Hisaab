"""The steps for connecting your own Telegram account."""

import re

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field, field_validator

from app.auth import User, current_user, require_app_request
from app.connections import Connections, Status
from app.failures import telegram

router = APIRouter(prefix="/api/telegram", tags=["telegram"])
changes = [Depends(require_app_request)]


def get_connections(request: Request) -> Connections:
    return request.app.state.connections


class StartRequest(BaseModel):
    api_id: int = Field(ge=1, lt=2**31)
    api_hash: str
    phone: str

    @field_validator("api_hash")
    @classmethod
    def check_hash(cls, value: str) -> str:
        if not re.fullmatch(r"[0-9a-f]{32}", value.strip().lower()):
            raise ValueError("The API hash is 32 letters and numbers")
        return value.strip().lower()

    @field_validator("phone")
    @classmethod
    def check_phone(cls, value: str) -> str:
        phone = re.sub(r"[\s()\-.]", "", value)
        if not re.fullmatch(r"\+[1-9]\d{6,14}", phone):
            raise ValueError("That isn't a phone number. Check the country code and the number")
        return phone


class CodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class PasswordRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class Disconnected(BaseModel):
    session_ended: bool


@router.get("/status")
async def status(
    user: User = Depends(current_user), connections: Connections = Depends(get_connections)
) -> Status:
    return await connections.status(user.id)


@router.post("/start", dependencies=changes)
async def start(
    body: StartRequest,
    user: User = Depends(current_user),
    connections: Connections = Depends(get_connections),
) -> Status:
    return await telegram(connections.start(user.id, body.api_id, body.api_hash, body.phone))


@router.post("/code", dependencies=changes)
async def code(
    body: CodeRequest,
    user: User = Depends(current_user),
    connections: Connections = Depends(get_connections),
) -> Status:
    return await telegram(connections.enter_code(user.id, re.sub(r"[\s-]", "", body.code)))


@router.post("/password", dependencies=changes)
async def password(
    body: PasswordRequest,
    user: User = Depends(current_user),
    connections: Connections = Depends(get_connections),
) -> Status:
    return await telegram(connections.enter_password(user.id, body.password))


@router.post("/bot", dependencies=changes)
async def bot(
    user: User = Depends(current_user), connections: Connections = Depends(get_connections)
) -> Status:
    """Opens the chat with Hisaab's bot, if that didn't work right after signing in."""
    return await telegram(connections.open_bot(user.id))


@router.post("/cancel", status_code=204, dependencies=changes)
async def cancel(
    user: User = Depends(current_user), connections: Connections = Depends(get_connections)
) -> None:
    await connections.cancel_login(user.id)


@router.delete("", dependencies=changes)
async def disconnect(
    user: User = Depends(current_user), connections: Connections = Depends(get_connections)
) -> Disconnected:
    return Disconnected(session_ended=await connections.disconnect(user.id))
