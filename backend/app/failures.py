"""Turns Telegram failures into clear HTTP errors."""

import asyncio
import logging
from collections.abc import Awaitable

from fastapi import HTTPException
from telethon import errors

logger = logging.getLogger(__name__)

RECONNECT = 409  # The page answers this by showing the "Connect Telegram" steps.


class TelegramDisconnected(Exception):
    """This person's Telegram session no longer works."""


REJECTED = {
    errors.MessageEditTimeExpiredError: "Telegram no longer allows editing that message",
    errors.ReactionInvalidError: "Telegram doesn't allow that reaction here",
    errors.PhotoInvalidDimensionsError: "That image is an unusual shape. Send it as a file instead",
    errors.ApiIdInvalidError: "That API ID and hash don't match. Copy both from my.telegram.org",
    errors.ApiIdPublishedFloodError: "Telegram has blocked that API ID. Create your own",
    errors.PhoneNumberInvalidError: "That phone number isn't valid. Start with + and country code",
    errors.PhoneNumberBannedError: "Telegram has banned that phone number",
    errors.PhoneNumberFloodError: "Too many codes were requested. Try again tomorrow",
    errors.PhoneNumberUnoccupiedError: "There's no Telegram account with that phone number",
    errors.PhonePasswordFloodError: "Too many attempts. Wait a while, then try again",
    errors.PhoneCodeInvalidError: "That code isn't right. Check it and try again",
    errors.PhoneCodeEmptyError: "Enter the code Telegram sent you",
    errors.PhoneCodeExpiredError: "That code has expired. Start again to get a new one",
    errors.PasswordHashInvalidError: "That password isn't right. Try again",
    errors.SendCodeUnavailableError: "Telegram can't send more codes right now. Try again later",
}


async def telegram[T](call: Awaitable[T]) -> T:
    try:
        return await call
    except HTTPException:
        raise
    except asyncio.CancelledError as error:
        if asyncio.current_task().cancelling():
            raise  # This request itself was cancelled.
        # Telethon does this to what is under way when its connection closes.
        raise HTTPException(503, "The connection to Telegram was closed. Try again") from error
    except LookupError as error:
        raise HTTPException(404, str(error)) from error
    except (TelegramDisconnected, errors.UnauthorizedError, errors.AuthKeyDuplicatedError) as error:
        raise HTTPException(
            RECONNECT, "Telegram has signed Hisaab out. Connect your account again"
        ) from error
    except errors.FloodWaitError as error:
        minutes = -(-error.seconds // 60)
        wait = f"{error.seconds} seconds" if minutes < 2 else f"{minutes} minutes"
        raise HTTPException(429, f"Telegram asks you to wait {wait}") from error
    except (errors.BadRequestError, errors.AuthKeyError) as error:
        logger.warning("Telegram rejected a request: %s", type(error).__name__)
        detail = REJECTED.get(type(error), "Telegram didn't accept that")
        raise HTTPException(400, detail) from error
    except Exception as error:
        logger.exception("Telegram request failed")
        raise HTTPException(502, "Could not reach Telegram") from error
