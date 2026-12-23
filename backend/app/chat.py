import logging
from collections.abc import Awaitable

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from telethon.errors import FloodWaitError

from app.auth import current_user, require_app_request
from app.telegram import Message, TelegramGateway, TelegramUnavailable

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"], dependencies=[Depends(current_user)])


def get_gateway(request: Request) -> TelegramGateway:
    return request.app.state.telegram


async def _telegram[T](call: Awaitable[T]) -> T:
    """Turns Telegram failures into clear HTTP errors."""
    try:
        return await call
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except TelegramUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except FloodWaitError as error:
        raise HTTPException(429, f"Telegram asks you to wait {error.seconds}s") from error
    except Exception as error:
        logger.exception("Telegram request failed")
        raise HTTPException(502, "Could not reach Telegram") from error


class ChatInfo(BaseModel):
    bot_name: str = "Instinct"
    bot_username: str


class History(BaseModel):
    messages: list[Message]
    has_more: bool


class SendRequest(BaseModel):
    text: str = Field(max_length=4096)

    @field_validator("text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message is empty")
        return value.strip()


class PressRequest(BaseModel):
    row: int = Field(ge=0)
    column: int = Field(ge=0)


class PressResult(BaseModel):
    notice: str | None


@router.get("/info")
async def info(request: Request) -> ChatInfo:
    return ChatInfo(bot_username=request.app.state.settings.telegram_bot_username.lstrip("@"))


@router.get("/messages")
async def history(
    limit: int = Query(50, ge=1, le=100),
    before: int | None = Query(None, ge=1),
    gateway: TelegramGateway = Depends(get_gateway),
) -> History:
    messages, has_more = await _telegram(gateway.history(limit, before))
    return History(messages=messages, has_more=has_more)


@router.post("/messages", status_code=201, dependencies=[Depends(require_app_request)])
async def send(body: SendRequest, gateway: TelegramGateway = Depends(get_gateway)) -> Message:
    return await _telegram(gateway.send(body.text))


@router.post("/messages/{message_id}/press", dependencies=[Depends(require_app_request)])
async def press(
    message_id: int, body: PressRequest, gateway: TelegramGateway = Depends(get_gateway)
) -> PressResult:
    return PressResult(notice=await _telegram(gateway.press(message_id, body.row, body.column)))
