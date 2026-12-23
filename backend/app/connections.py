"""Signs people in to Telegram and keeps one live connection for each of them."""

import asyncio
import logging
import re
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException
from telethon import TelegramClient, errors, types

from app.accounts import AccountStore, Credentials
from app.failures import TelegramDisconnected
from app.telegram import TelegramGateway, make_client

logger = logging.getLogger(__name__)

LOGIN_SECONDS = 10 * 60
IDLE_SECONDS = 10 * 60
CODES_PER_HOUR = 5

Step = Literal["credentials", "code", "password", "bot", "ready"]


@dataclass
class Login:
    client: TelegramClient
    credentials: Credentials
    phone: str
    code_hash: str
    in_app: bool
    started: float
    step: Step = "code"


@dataclass
class Status:
    step: Step
    code_in_app: bool = False
    bot_username: str | None = None
    bot_name: str | None = None


async def _hang_up(client: TelegramClient) -> None:
    try:
        await client.disconnect()
    except Exception:
        logger.warning("Could not close a Telegram connection cleanly")


class Connections:
    def __init__(self, store: AccountStore) -> None:
        self._store = store
        self._logins: dict[str, Login] = {}
        self._codes: dict[str, deque[float]] = defaultdict(deque)
        self._gateways: dict[str, TelegramGateway] = {}
        self._used: dict[str, float] = {}
        # One per person, so nobody waits for somebody else's connection.
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    # Connecting an account

    async def status(self, user_id: str) -> Status:
        if login := self._logins.get(user_id):
            return Status(login.step, code_in_app=login.in_app)
        account = await self._store.get(user_id)
        if account is None:
            return Status("credentials")
        step = "ready" if account.bot_username else "bot"
        return Status(step, bot_username=account.bot_username, bot_name=account.bot_name)

    def _count_code(self, user_id: str) -> None:
        """Stops anyone using this server to flood a phone with login codes."""
        now, sent = time.monotonic(), self._codes[user_id]
        while sent and now - sent[0] > 3600:
            sent.popleft()
        if len(sent) >= CODES_PER_HOUR:
            raise HTTPException(429, "You've asked for too many codes. Try again in an hour")
        sent.append(now)

    async def start(self, user_id: str, api_id: int, api_hash: str, phone: str) -> Status:
        async with self._locks[user_id]:
            self._count_code(user_id)
            await self._cancel(user_id)
            credentials = Credentials(api_id=api_id, api_hash=api_hash, session="")
            client = make_client(credentials)
            try:
                await client.connect()
                sent = await client.send_code_request(phone)
            except BaseException:
                await _hang_up(client)
                raise
            self._logins[user_id] = Login(
                client=client,
                credentials=credentials,
                phone=phone,
                code_hash=sent.phone_code_hash,
                in_app=isinstance(sent.type, types.auth.SentCodeTypeApp),
                started=time.monotonic(),
            )
        return await self.status(user_id)

    def _login(self, user_id: str, step: Step) -> Login:
        login = self._logins.get(user_id)
        if login is None or login.step != step:
            raise HTTPException(400, "That took too long. Start again to get a new code")
        return login

    async def enter_code(self, user_id: str, code: str) -> Status:
        async with self._locks[user_id]:
            login = self._login(user_id, "code")
            try:
                await login.client.sign_in(
                    phone=login.phone, code=code, phone_code_hash=login.code_hash
                )
                await self._finish(user_id, login)
            except errors.SessionPasswordNeededError:
                login.step = "password"
            except errors.PhoneCodeExpiredError:
                await self._cancel(user_id)
                raise
        return await self.status(user_id)

    async def enter_password(self, user_id: str, password: str) -> Status:
        async with self._locks[user_id]:
            login = self._login(user_id, "password")
            await login.client.sign_in(password=password)
            await self._finish(user_id, login)
        return await self.status(user_id)

    async def _finish(self, user_id: str, login: Login) -> None:
        login.credentials.session = login.client.session.save()
        await self._store.save(user_id, login.credentials)
        await self._cancel(user_id)
        await self._drop(user_id)

    async def _cancel(self, user_id: str) -> None:
        if login := self._logins.pop(user_id, None):
            await _hang_up(login.client)

    async def cancel_login(self, user_id: str) -> None:
        async with self._locks[user_id]:
            await self._cancel(user_id)

    async def choose_bot(self, user_id: str, username: str) -> Status:
        async with self._locks[user_id]:
            account = await self._store.get(user_id)
            if account is None:
                raise TelegramDisconnected
            await self._drop(user_id)
            client = make_client(account.credentials)
            try:
                await client.connect()
                if not await client.is_user_authorized():
                    raise TelegramDisconnected
                try:
                    bot = await client.get_entity(username)
                except (ValueError, errors.UsernameInvalidError, errors.UsernameNotOccupiedError):
                    bot = None
            finally:
                await _hang_up(client)
            if not isinstance(bot, types.User) or not bot.bot:
                raise LookupError(f"There's no bot called @{username}")
            await self._store.set_bot(user_id, username, bot.first_name or username)
        return await self.status(user_id)

    async def disconnect(self, user_id: str) -> bool:
        """Forgets the account. Returns whether Telegram also confirmed ending the session."""
        async with self._locks[user_id]:
            await self._cancel(user_id)
            await self._drop(user_id)
            account = await self._store.get(user_id)
            await self._store.delete(user_id)
            if account is None:
                return True
            client = make_client(account.credentials)
            try:
                await asyncio.wait_for(client.connect(), 15)
                return await asyncio.wait_for(client.log_out(), 15)
            except Exception:
                logger.warning("Could not end a Telegram session")
                return False
            finally:
                await _hang_up(client)

    # Using a connected account

    async def gateway(self, user_id: str) -> TelegramGateway:
        async with self._locks[user_id]:
            self._used[user_id] = time.monotonic()
            if user_id not in self._gateways:
                account = await self._store.get(user_id)
                if account is None or not account.bot_username:
                    raise TelegramDisconnected
                self._gateways[user_id] = TelegramGateway(account.credentials, account.bot_username)
            return self._gateways[user_id]

    async def _drop(self, user_id: str) -> None:
        self._used.pop(user_id, None)
        if gateway := self._gateways.pop(user_id, None):
            await gateway.close()

    async def drop(self, user_id: str) -> None:
        async with self._locks[user_id]:
            await self._drop(user_id)

    async def tidy(self) -> None:
        """Closes connections nobody is using. An open page keeps its own in use."""
        now = time.monotonic()
        for user_id in [u for u, used in self._used.items() if now - used > IDLE_SECONDS]:
            await self.drop(user_id)
        for user_id in [u for u, x in self._logins.items() if now - x.started > LOGIN_SECONDS]:
            await self.cancel_login(user_id)

    async def tidy_forever(self) -> None:
        while True:
            await asyncio.sleep(60)
            try:
                await self.tidy()
            except Exception:
                logger.exception("Could not tidy connections")

    async def close(self) -> None:
        for user_id in list(self._logins):
            await self.cancel_login(user_id)
        for user_id in list(self._gateways):
            await self.drop(user_id)


_USERNAME = re.compile(r"(?:https?://)?(?:t\.me/|telegram\.me/)?@?([A-Za-z]\w{3,31})/?", re.ASCII)


def bot_username(value: str) -> str:
    """Accepts name, @name or a t.me link."""
    match = _USERNAME.fullmatch(value.strip())
    if not match:
        raise ValueError("That doesn't look like a Telegram username")
    return match[1]
