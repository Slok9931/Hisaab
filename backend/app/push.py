"""Sends notifications to people's browsers and phones, even when Hisaab is closed there."""

import asyncio
import hashlib
import hmac
import json
import logging
import re
from urllib.parse import urlsplit

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from fastapi import APIRouter, Depends, HTTPException, Request
from py_vapid import Vapid
from py_vapid.utils import b64urlencode
from pydantic import BaseModel, Field, field_validator
from pywebpush import WebPushException, webpush

from app.accounts import AccountStore
from app.auth import User, current_user, require_app_request
from app.config import Settings

logger = logging.getLogger(__name__)

KEEP_SECONDS = 24 * 60 * 60  # How long the push service keeps trying a phone that is off.
MAX_TEXT = 200
P256_ORDER = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551

# The push services of Chrome (and most browsers on Android), Firefox, Safari and Edge. The server
# sends requests to these addresses, so a browser can't be allowed to name just any address.
PUSH_HOSTS = re.compile(
    r"fcm\.googleapis\.com"
    r"|([a-z0-9-]+\.)*push\.services\.mozilla\.com"
    r"|([a-z0-9-]+\.)*push\.apple\.com"
    r"|([a-z0-9-]+\.)*notify\.windows\.com"
)


class Pusher:
    def __init__(self, store: AccountStore, settings: Settings) -> None:
        self._store = store
        # Identifies this server to push services. Made from ENCRYPTION_KEY, so there is no
        # extra key to set up, and it stays the same after a restart.
        secret = settings.encryption_key.get_secret_value().encode()
        number = int.from_bytes(hmac.new(secret, b"hisaab web push", hashlib.sha512).digest())
        private = ec.derive_private_key(number % (P256_ORDER - 1) + 1, ec.SECP256R1())
        self._vapid = Vapid(private_key=private)
        self.public_key = b64urlencode(
            private.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
        )
        # Push services want a contact address for the sender.
        self._contact = settings.public_url if settings.secure_cookies else "https://example.com"

    async def send(
        self, user_id: str, title: str, body: str, tag: str, url: str = "/#chat", **details
    ) -> int:
        """Opens `url` when pressed. Returns how many devices the push services accepted it for."""
        message = {"title": title[:MAX_TEXT], "body": body[:MAX_TEXT], "tag": tag, "url": url}
        data = json.dumps(message | details)
        devices = await self._store.devices(user_id)
        sent = await asyncio.gather(*(self._send_one(user_id, d, data) for d in devices))
        return sum(sent)

    async def _send_one(self, user_id: str, device: dict, data: str) -> bool:
        try:
            await asyncio.to_thread(
                webpush,
                subscription_info=device,
                data=data,
                vapid_private_key=self._vapid,
                vapid_claims={"sub": self._contact},
                ttl=KEEP_SECONDS,
                headers={"Urgency": "high"},  # Otherwise a sleeping phone may show it much later.
                timeout=10,
            )
            return True
        except WebPushException as error:
            status = getattr(error.response, "status_code", None)
            if status in (404, 410):  # Notifications were turned off in the browser.
                await self._store.remove_device(user_id, device["endpoint"])
            else:
                logger.warning("A push service refused a notification: %s", status)
        except Exception as error:
            logger.warning("Could not send a notification: %s", type(error).__name__)
        return False


router = APIRouter(prefix="/api/push", tags=["push"], dependencies=[Depends(current_user)])
changes = [Depends(require_app_request)]


def get_pusher(request: Request) -> Pusher:
    return request.app.state.pusher


def get_store(request: Request) -> AccountStore:
    return request.app.state.store


class Endpoint(BaseModel):
    endpoint: str = Field(max_length=2000)

    @field_validator("endpoint")
    @classmethod
    def known_service(cls, value: str) -> str:
        try:
            url = urlsplit(value)
            known = url.scheme == "https" and url.port is None and url.username is None
        except ValueError:
            known = False
        if not known or not PUSH_HOSTS.fullmatch(url.hostname or ""):
            raise ValueError("Notifications aren't supported in this browser")
        return value


class Keys(BaseModel):
    p256dh: str = Field(pattern=r"^[\w-]{80,100}=*$")
    auth: str = Field(pattern=r"^[\w-]{16,40}=*$")


class Subscription(Endpoint):
    keys: Keys


class Key(BaseModel):
    key: str


@router.get("/key")
async def key(pusher: Pusher = Depends(get_pusher)) -> Key:
    return Key(key=pusher.public_key)


@router.post("/devices", status_code=204, dependencies=changes)
async def add(
    body: Subscription,
    user: User = Depends(current_user),
    store: AccountStore = Depends(get_store),
) -> None:
    await store.add_device(user.id, body.model_dump())


@router.delete("/devices", status_code=204, dependencies=changes)
async def remove(
    body: Endpoint,
    user: User = Depends(current_user),
    store: AccountStore = Depends(get_store),
) -> None:
    await store.remove_device(user.id, body.endpoint)


@router.post("/test", status_code=204, dependencies=changes)
async def test(user: User = Depends(current_user), pusher: Pusher = Depends(get_pusher)) -> None:
    """Shows that it works, right after turning notifications on."""
    if not await pusher.send(user.id, "Hisaab", "Notifications are on", "hisaab"):
        raise HTTPException(502, "The notification couldn't be sent. Try again later")
