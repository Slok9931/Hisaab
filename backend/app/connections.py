"""Signs people in to Telegram and keeps one live connection for each of them."""

import asyncio
import logging
import math
import secrets
import time
from collections import defaultdict, deque
from collections.abc import Coroutine
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException
from telethon import TelegramClient, errors, types

from app.accounts import Account, AccountStore, Credentials
from app.failures import TelegramDisconnected
from app.news import NewsStore
from app.push import Pusher
from app.telegram import News, TelegramGateway, make_client

logger = logging.getLogger(__name__)

BOT_USERNAME = "instinct_telegram_bot"  # Hisaab is made for this bot only.
LOGIN_SECONDS = 10 * 60
IDLE_SECONDS = 10 * 60
CODES_PER_HOUR = 5
TEND_SECONDS = 5  # How soon this server notices that another one wants a session.
HANDOVER_SECONDS = 20
READ_SECONDS = 3  # An open page marks a message read within this, so nothing is sent for it.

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


def has_bot(account: Account) -> bool:
    """Not for accounts from when people could choose another bot."""
    return (account.bot_username or "").lower() == BOT_USERNAME


async def _hang_up(client: TelegramClient) -> None:
    try:
        await client.disconnect()
    except Exception:
        logger.warning("Could not close a Telegram connection cleanly")


class Connections:
    def __init__(self, store: AccountStore, pusher: Pusher, stories: NewsStore) -> None:
        self._store = store
        self._pusher = pusher
        self._stories = stories
        self._server = secrets.token_hex(8)
        self._watched: set[str] = set()
        self._sending: set[asyncio.Task] = set()
        self._logins: dict[str, Login] = {}
        self._codes: dict[str, deque[float]] = defaultdict(deque)
        self._gateways: dict[str, TelegramGateway] = {}
        self._used: dict[str, float] = {}
        # One per person, so nobody waits for somebody else's connection.
        self._locks: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._reading: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    # Connecting an account

    async def status(self, user_id: str) -> Status:
        if login := self._logins.get(user_id):
            return Status(login.step, code_in_app=login.in_app)
        account = await self._store.get(user_id)
        if account is None:
            return Status("credentials")
        if not has_bot(account):
            return Status("bot")
        return Status("ready", bot_username=account.bot_username, bot_name=account.bot_name)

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
        try:
            await self._open_bot(user_id, login.client)
        except Exception as error:  # Signing in has worked. The page opens the chat again.
            logger.warning("Could not open the bot's chat: %s", type(error).__name__)
        await self._cancel(user_id)
        await self._drop(user_id)

    async def _cancel(self, user_id: str) -> None:
        if login := self._logins.pop(user_id, None):
            await _hang_up(login.client)

    async def cancel_login(self, user_id: str) -> None:
        async with self._locks[user_id]:
            await self._cancel(user_id)

    async def _open_bot(self, user_id: str, client: TelegramClient) -> None:
        try:
            bot = await client.get_entity(BOT_USERNAME)
        except (ValueError, errors.UsernameInvalidError, errors.UsernameNotOccupiedError):
            bot = None
        if not isinstance(bot, types.User) or not bot.bot:
            raise LookupError(f"Telegram can't find @{BOT_USERNAME} right now. Try again later")
        await self._store.set_bot(user_id, BOT_USERNAME, bot.first_name or BOT_USERNAME)

    async def open_bot(self, user_id: str) -> Status:
        """For someone who is signed in to Telegram, but whose chat isn't open yet."""
        async with self._locks[user_id]:
            account = await self._store.get(user_id)
            if account is None:
                raise TelegramDisconnected
            await self._drop(user_id)
            await self._take_hold(user_id)
            client = make_client(account.credentials)
            try:
                await client.connect()
                if not await client.is_user_authorized():
                    raise TelegramDisconnected
                await self._open_bot(user_id, client)
            finally:
                await _hang_up(client)
                await self._store.let_go(user_id, self._server)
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
            try:
                await self._take_hold(user_id)
            except HTTPException:
                pass  # The session is ending anyway.
            client = make_client(account.credentials)
            try:
                await asyncio.wait_for(client.connect(), 15)
                return await asyncio.wait_for(client.log_out(), 15)
            except Exception:
                logger.warning("Could not end a Telegram session")
                return False
            finally:
                await _hang_up(client)
                await self._store.let_go(user_id, self._server)

    async def delete_everything(self, user_id: str) -> bool:
        """Ends the Telegram session, then deletes all there is about this person.

        Returns whether Telegram confirmed ending the session.
        """
        ended = await self.disconnect(user_id)
        async with self._reading[user_id]:  # Stories that were being read would be added after.
            await self._store.delete_everything(user_id)
        return ended

    # Using a connected account

    async def _take_hold(self, user_id: str) -> None:
        """Waits for another server to stop using this person's session."""
        deadline = time.monotonic() + HANDOVER_SECONDS
        while not await self._store.take_hold(user_id, self._server, ask=True):
            if time.monotonic() > deadline:
                raise HTTPException(503, "Hisaab is in use on another server. Trying again")
            await asyncio.sleep(1)

    def _open(self, user_id: str, account: Account) -> TelegramGateway:
        gateway = TelegramGateway(account.credentials, account.bot_username)

        def on_news(news: News) -> None:
            if news.kind == "message" and self._stories.reads(news.text):
                self._later(self._read_stories(user_id, gateway))
            else:
                self._later(self._announce(user_id, account, news))

        gateway.on_news = on_news
        gateway.on_start = lambda: self._later(self._read_stories(user_id, gateway))
        self._gateways[user_id] = gateway
        self._later(self._read_stories(user_id, gateway))  # Some may have come meanwhile.
        return gateway

    async def gateway(self, user_id: str) -> TelegramGateway:
        async with self._locks[user_id]:
            if user_id not in self._gateways:
                account = await self._store.get(user_id)
                if account is None or not has_bot(account):
                    raise TelegramDisconnected
                await self._take_hold(user_id)
                self._open(user_id, account)
            self._used[user_id] = time.monotonic()
            return self._gateways[user_id]

    async def _drop(self, user_id: str) -> None:
        self._used.pop(user_id, None)
        if gateway := self._gateways.pop(user_id, None):
            try:
                await gateway.close()
            finally:
                await self._store.let_go(user_id, self._server)

    async def drop(self, user_id: str) -> None:
        async with self._locks[user_id]:
            await self._drop(user_id)

    # Notifications

    def _later(self, work: Coroutine) -> None:
        task = asyncio.create_task(work)
        self._sending.add(task)
        task.add_done_callback(self._sending.discard)

    async def _read_stories(self, user_id: str, gateway: TelegramGateway) -> None:
        """Puts the bot's #news and #review messages where they belong.

        Also asks for news after /start.
        """
        try:
            async with self._reading[user_id]:
                await self._stories.read_chat(user_id, gateway)
        except Exception as error:
            logger.warning("Could not look for news: %s", type(error).__name__)

    async def _announce(self, user_id: str, account: Account, news: News) -> None:
        await asyncio.sleep(READ_SECONDS)
        if news.unseen():  # otherwise you saw it meanwhile, on any device
            name = account.bot_name or account.bot_username
            # A new notification replaces the last one of its kind, so a reaction never hides
            # a message you haven't read.
            await self._pusher.send(user_id, name, news.text, f"{account.bot_username}-{news.kind}")

    async def watch(self) -> None:
        """Stays connected for everyone who wants notifications, so new messages are noticed."""
        self._watched = await self._store.people_with_devices()
        await asyncio.gather(*(self._watch(user_id) for user_id in self._watched))

    async def _watch(self, user_id: str) -> None:
        try:
            async with self._locks[user_id]:
                gateway = self._gateways.get(user_id)
                if gateway is None:
                    account = await self._store.get(user_id)
                    if account is None or not has_bot(account):
                        return
                    if not await self._store.take_hold(user_id, self._server, ask=False):
                        return  # Another server is watching.
                    gateway = self._open(user_id, account)
            await asyncio.wait_for(gateway.stay_connected(), 30)
        except (TelegramDisconnected, errors.UnauthorizedError, errors.AuthKeyDuplicatedError):
            async with self._locks[user_id]:
                if self._gateways.get(user_id) is not gateway:
                    return  # You have connected again meanwhile.
                await self._drop(user_id)
                await self._store.delete(user_id)  # It can't be used again.
            text = "Telegram has signed Hisaab out. Open Hisaab to connect again"
            await self._pusher.send(user_id, "Hisaab", text, "hisaab")
        except Exception as error:
            logger.warning("Could not watch for new messages: %s", type(error).__name__)

    async def keep_holds(self) -> None:
        """Lets go of sessions that another server needs."""
        if self._gateways:
            busy = {user_id for user_id, g in self._gateways.items() if g.uploads}
            holds = self._store.keep_holds(self._server, list(self._gateways), busy)
            for user_id in await holds:
                await self.drop(user_id)

    async def tidy(self) -> None:
        """Closes connections nobody is using. An open page keeps its own in use."""
        now = time.monotonic()
        for user_id in list(self._gateways):
            idle = now - self._used.get(user_id, -math.inf) > IDLE_SECONDS
            if idle and user_id not in self._watched:
                await self.drop(user_id)
        for user_id in [u for u, x in self._logins.items() if now - x.started > LOGIN_SECONDS]:
            await self.cancel_login(user_id)

    async def _forever(self, seconds: float, *jobs) -> None:
        while True:
            for job in jobs:
                try:
                    await job()
                except Exception:
                    logger.exception("Could not look after connections")
            await asyncio.sleep(seconds)

    async def tend_forever(self) -> None:
        await asyncio.gather(
            self._forever(TEND_SECONDS, self.keep_holds),
            self._forever(30, self.watch, self.tidy),
        )

    async def close(self) -> None:
        for task in self._sending:
            task.cancel()
        for user_id in list(self._logins):
            await self.cancel_login(user_id)
        for user_id in list(self._gateways):
            await self.drop(user_id)
