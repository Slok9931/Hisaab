import logging
import re
from collections.abc import Awaitable
from typing import get_args
from urllib.parse import quote

import av
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator
from starlette.datastructures import UploadFile
from telethon import errors

from app.auth import current_user, require_app_request
from app.messages import Message
from app.telegram import (
    BotInfo,
    SendMode,
    TelegramGateway,
    TelegramUnavailable,
    Updates,
)

logger = logging.getLogger(__name__)

MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_CAPTION = 1024
POLL_SECONDS = 15

# Only these may open inside the app. Anything else, such as HTML or SVG, is a download.
INLINE_TYPES = {
    "image/jpeg", "image/png", "image/webp", "image/gif",
    "video/mp4", "video/webm", "video/quicktime",
    "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/webm",
    "audio/wav", "audio/x-wav", "audio/flac",
}  # fmt: skip

REJECTED = {
    errors.MessageEditTimeExpiredError: "Telegram no longer allows editing that message",
    errors.ReactionInvalidError: "Telegram doesn't allow that reaction here",
    errors.PhotoInvalidDimensionsError: "That image is an unusual shape. Send it as a file instead",
}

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
    except errors.FloodWaitError as error:
        raise HTTPException(429, f"Telegram asks you to wait {error.seconds}s") from error
    except errors.BadRequestError as error:
        logger.warning("Telegram rejected a request: %s", type(error).__name__)
        detail = REJECTED.get(type(error), "Telegram didn't accept that")
        raise HTTPException(400, detail) from error
    except Exception as error:
        logger.exception("Telegram request failed")
        raise HTTPException(502, "Could not reach Telegram") from error


class History(BaseModel):
    messages: list[Message]
    has_more: bool


class TextRequest(BaseModel):
    text: str = Field(max_length=4096)

    @field_validator("text")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message is empty")
        return value.strip()


class SendRequest(TextRequest):
    reply_to: int | None = Field(None, ge=1)


class ReactRequest(BaseModel):
    emoji: str | None = Field(None, min_length=1, max_length=16)


class ReadRequest(BaseModel):
    up_to: int = Field(ge=1)


class PressRequest(BaseModel):
    row: int = Field(ge=0)
    column: int = Field(ge=0)


class PressResult(BaseModel):
    notice: str | None


@router.get("/info")
async def info(gateway: TelegramGateway = Depends(get_gateway)) -> BotInfo:
    return await _telegram(gateway.info())


@router.get("/avatar")
async def avatar(gateway: TelegramGateway = Depends(get_gateway)) -> Response:
    data = await _telegram(gateway.avatar())
    return Response(data, media_type=_image_type(data), headers=SAFE_HEADERS)


@router.get("/updates")
async def updates(
    since: int | None = None, gateway: TelegramGateway = Depends(get_gateway)
) -> Updates:
    """Waits for the next change, so the page can react at once without constant polling."""
    return await _telegram(gateway.updates(since, POLL_SECONDS))


@router.get("/messages")
async def history(
    limit: int = Query(50, ge=1, le=100),
    before: int | None = Query(None, ge=1),
    gateway: TelegramGateway = Depends(get_gateway),
) -> History:
    messages, has_more = await _telegram(gateway.history(limit, before))
    return History(messages=messages, has_more=has_more)


# A POST, so that what you search for stays out of the server's address logs.
class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=200)


@router.post("/search", dependencies=[Depends(require_app_request)])
async def search(
    body: SearchRequest, gateway: TelegramGateway = Depends(get_gateway)
) -> list[Message]:
    return await _telegram(gateway.search(body.query))


@router.post("/messages", status_code=201, dependencies=[Depends(require_app_request)])
async def send(body: SendRequest, gateway: TelegramGateway = Depends(get_gateway)) -> Message:
    return await _telegram(gateway.send(body.text, body.reply_to))


@router.post("/files", status_code=201, dependencies=[Depends(require_app_request)])
async def send_file(request: Request, gateway: TelegramGateway = Depends(get_gateway)) -> Message:
    """Form fields: file, and optionally mode, caption and reply_to.

    The form is read here, not declared as parameters, because FastAPI would otherwise accept
    the whole upload before checking who is signed in.
    """
    length = request.headers.get("content-length", "")
    if not length.isdigit():
        raise HTTPException(411, "Upload size is missing")
    if int(length) > MAX_FILE_BYTES + 64 * 1024:
        raise HTTPException(413, f"Files can be up to {MAX_FILE_BYTES // 1024**2} MB")

    async with request.form(max_files=1, max_fields=3) as form:
        file = form.get("file")
        mode = form.get("mode", "auto")
        caption = str(form.get("caption", "")).strip()
        reply_to = str(form.get("reply_to", ""))
        if not isinstance(file, UploadFile) or not file.size:
            raise HTTPException(422, "Choose a file that isn't empty")
        if mode not in get_args(SendMode) or (reply_to and not reply_to.isdecimal()):
            raise HTTPException(422, "Upload details are not valid")
        if len(caption) > MAX_CAPTION:
            raise HTTPException(422, f"Captions can be up to {MAX_CAPTION} characters")
        name = re.sub(r"[\x00-\x1f/\\\\]", "_", file.filename or "file")[-200:]
        try:
            return await _telegram(
                gateway.send_file(
                    file.file, file.size, name, mode, caption, int(reply_to) if reply_to else None
                )
            )
        except HTTPException as error:
            if isinstance(error.__cause__, av.FFmpegError | ValueError):
                raise HTTPException(422, "That recording could not be read") from error
            raise


@router.patch("/messages/{message_id}", dependencies=[Depends(require_app_request)])
async def edit(
    message_id: int, body: TextRequest, gateway: TelegramGateway = Depends(get_gateway)
) -> Message:
    return await _telegram(gateway.edit(message_id, body.text))


@router.delete(
    "/messages/{message_id}", status_code=204, dependencies=[Depends(require_app_request)]
)
async def delete(message_id: int, gateway: TelegramGateway = Depends(get_gateway)) -> None:
    await _telegram(gateway.delete(message_id))


@router.put("/messages/{message_id}/reaction", dependencies=[Depends(require_app_request)])
async def react(
    message_id: int, body: ReactRequest, gateway: TelegramGateway = Depends(get_gateway)
) -> Message:
    return await _telegram(gateway.react(message_id, body.emoji))


@router.post("/read", status_code=204, dependencies=[Depends(require_app_request)])
async def mark_read(body: ReadRequest, gateway: TelegramGateway = Depends(get_gateway)) -> None:
    await _telegram(gateway.mark_read(body.up_to))


def _byte_range(header: str | None, size: int) -> tuple[int, int] | None:
    """First and last byte asked for. None means the whole file."""
    match = re.fullmatch(r"bytes=(\d*)-(\d*)", header or "")
    if not match or not any(match.groups()):
        return None
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last) if last else size - 1, size - 1)
    else:
        start, end = max(size - int(last), 0), size - 1
    if start > end:
        raise HTTPException(
            416, "That part of the file does not exist", {"Content-Range": f"bytes */{size}"}
        )
    return start, end


SAFE_HEADERS = {
    "Cache-Control": "private, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; sandbox",
}


@router.get("/messages/{message_id}/media")
async def media(
    message_id: int,
    request: Request,
    download: bool = False,
    gateway: TelegramGateway = Depends(get_gateway),
) -> Response:
    details, raw = await _telegram(gateway.media(message_id))
    inline = details.mime in INLINE_TYPES and not download
    headers = SAFE_HEADERS | {
        "Content-Disposition": f"{'inline' if inline else 'attachment'}; "
        f"filename*=UTF-8''{quote(details.name or f'file-{message_id}', safe='')}"
    }
    mime = details.mime if inline else "application/octet-stream"
    if details.kind == "photo":
        data = await _telegram(gateway.picture(raw, thumb=False))
        return Response(data, media_type=mime, headers=headers)

    size = details.size or 0
    wanted = _byte_range(request.headers.get("range"), size)
    start, end = wanted or (0, size - 1)
    headers |= {"Accept-Ranges": "bytes", "Content-Length": str(end - start + 1)}
    if wanted:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
    return StreamingResponse(
        gateway.stream(raw, start, end - start + 1),
        status_code=206 if wanted else 200,
        media_type=mime,
        headers=headers,
    )


@router.get("/messages/{message_id}/thumb")
async def thumb(message_id: int, gateway: TelegramGateway = Depends(get_gateway)) -> Response:
    _, raw = await _telegram(gateway.media(message_id))
    data = await _telegram(gateway.picture(raw, thumb=True))
    return Response(data, media_type=_image_type(data), headers=SAFE_HEADERS)


@router.get("/messages/{message_id}/preview")
async def preview(message_id: int, gateway: TelegramGateway = Depends(get_gateway)) -> Response:
    data = await _telegram(gateway.preview_picture(message_id))
    return Response(data, media_type=_image_type(data), headers=SAFE_HEADERS)


def _image_type(data: bytes) -> str:
    return "image/webp" if data[8:12] == b"WEBP" else "image/jpeg"


@router.post("/messages/{message_id}/press", dependencies=[Depends(require_app_request)])
async def press(
    message_id: int, body: PressRequest, gateway: TelegramGateway = Depends(get_gateway)
) -> PressResult:
    return PressResult(notice=await _telegram(gateway.press(message_id, body.row, body.column)))
