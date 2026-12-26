"""Stores each person's Telegram connection and notification devices, with secrets encrypted."""

import base64
import hashlib
import hmac
import json
import time
from datetime import UTC, datetime

from cryptography.fernet import Fernet, InvalidToken
from pydantic import BaseModel
from sqlalchemy import (
    Connection,
    DateTime,
    Float,
    String,
    Text,
    delete,
    inspect,
    make_url,
    select,
    text,
    update,
)  # fmt: skip
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.schema import CreateColumn

from app.config import Settings


class Credentials(BaseModel):
    api_id: int
    api_hash: str
    session: str  # gives full access to the person's Telegram account


class Account(BaseModel):
    user_id: str
    credentials: Credentials
    bot_username: str | None = None
    bot_name: str | None = None


class Base(DeclarativeBase):
    pass


class AccountRow(Base):
    __tablename__ = "telegram_accounts"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    credentials: Mapped[str] = mapped_column(Text)
    bot_username: Mapped[str | None] = mapped_column(String(64))
    bot_name: Mapped[str | None] = mapped_column(String(255))
    connected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class DeviceRow(Base):
    """A browser that asked for notifications."""

    __tablename__ = "push_devices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # hash of its push address
    user_id: Mapped[str] = mapped_column(String(255), index=True)
    subscription: Mapped[str] = mapped_column(Text)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class HoldRow(Base):
    """Which server is using a person's Telegram session.

    Telegram ends a session that two places use at once, such as the old and new server during
    a deploy, or the live site and a developer's computer.
    """

    __tablename__ = "telegram_holds"

    user_id: Mapped[str] = mapped_column(String(255), primary_key=True)
    server: Mapped[str] = mapped_column(String(32))
    seen: Mapped[float] = mapped_column(Float)
    wanted_by: Mapped[str | None] = mapped_column(String(32))


HOLD_SECONDS = 60  # A server that stopped without letting go loses its hold after this.
MAX_DEVICES = 10


def device_id(endpoint: str) -> str:
    return hashlib.sha256(endpoint.encode()).hexdigest()


def make_engine(database: str) -> AsyncEngine:
    url = make_url(database)
    if url.get_backend_name() != "postgresql":
        return create_async_engine(url)
    # Supabase's poolers may hand each query to a different connection, which breaks prepared
    # statements, and its free plan allows few connections.
    options: dict = {"prepare_threshold": None}
    if (url.host or "").endswith((".supabase.com", ".supabase.co")) and "sslmode" not in url.query:
        options["sslmode"] = "require"
    return create_async_engine(
        url, pool_pre_ping=True, pool_size=3, max_overflow=2, connect_args=options
    )


def _add_missing_columns(connection: Connection) -> None:
    """New tables are created whole, but existing ones only get their new columns this way."""
    postgres = connection.dialect.name == "postgresql"
    known = inspect(connection)
    for table in Base.metadata.sorted_tables:
        existing = {column["name"] for column in known.get_columns(table.name)}
        for column in table.columns:
            if column.name not in existing:
                definition = CreateColumn(column).compile(dialect=connection.dialect)
                unless = "IF NOT EXISTS " if postgres else ""  # Another server may be starting too.
                connection.execute(
                    text(f"ALTER TABLE {table.name} ADD COLUMN {unless}{definition}")
                )


async def create_tables(engine: AsyncEngine) -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
        await connection.run_sync(_add_missing_columns)
        if engine.dialect.name == "postgresql":
            # Supabase can publish tables through its web API. With row level security and no
            # policies, that API sees nothing, while this server, as the owner, is unaffected.
            # Only where it is missing: it needs the table to itself, so a connection that was cut
            # off while reading would hold up every start, and with it every deploy.
            unprotected = await connection.scalars(
                text(
                    "SELECT relname FROM pg_class WHERE relkind = 'r' AND NOT relrowsecurity"
                    " AND relnamespace = current_schema()::regnamespace"
                )
            )
            for table in set(unprotected) & set(Base.metadata.tables):
                await connection.execute(text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))


class AccountStore:
    def __init__(self, settings: Settings) -> None:
        self._engine = make_engine(settings.database)
        self._session = async_sessionmaker(self._engine, expire_on_commit=False)
        self._key = settings.encryption_key.get_secret_value().encode()

    def _cipher(self, user_id: str) -> Fernet:
        """A key per person, so one person's stored value is useless under another's id."""
        key = hmac.new(self._key, user_id.encode(), hashlib.sha256).digest()
        return Fernet(base64.urlsafe_b64encode(key))

    @property
    def sessions(self) -> async_sessionmaker:
        return self._session

    async def open(self) -> None:
        await create_tables(self._engine)

    async def close(self) -> None:
        await self._engine.dispose()

    async def get(self, user_id: str) -> Account | None:
        async with self._session() as session:
            row = await session.get(AccountRow, user_id)
        if row is None:
            return None
        try:
            secret = self._cipher(user_id).decrypt(row.credentials.encode())
        except InvalidToken:
            return None  # ENCRYPTION_KEY has changed, so this person has to connect again.
        return Account(
            user_id=user_id,
            credentials=Credentials.model_validate_json(secret),
            bot_username=row.bot_username,
            bot_name=row.bot_name,
        )

    async def save(self, user_id: str, credentials: Credentials) -> None:
        """Replaces any earlier connection. The bot is added afterwards."""
        secret = self._cipher(user_id).encrypt(credentials.model_dump_json().encode())
        row = AccountRow(
            user_id=user_id,
            credentials=secret.decode(),
            bot_username=None,
            bot_name=None,
            connected_at=datetime.now(UTC),
        )
        async with self._session.begin() as session:
            await session.merge(row)

    async def set_bot(self, user_id: str, username: str, name: str) -> None:
        async with self._session.begin() as session:
            await session.execute(
                update(AccountRow)
                .where(AccountRow.user_id == user_id)
                .values(bot_username=username, bot_name=name[:255])
            )

    async def delete(self, user_id: str) -> None:
        async with self._session.begin() as session:
            await session.execute(delete(AccountRow).where(AccountRow.user_id == user_id))

    async def delete_everything(self, user_id: str) -> None:
        """Every table has a user_id, so new ones are covered too."""
        async with self._session.begin() as session:
            for table in reversed(Base.metadata.sorted_tables):
                await session.execute(delete(table).where(table.c.user_id == user_id))

    # Devices that get notifications

    async def add_device(self, user_id: str, subscription: dict) -> None:
        """A browser has one address, so it moves to whoever turned notifications on last."""
        secret = self._cipher(user_id).encrypt(json.dumps(subscription).encode()).decode()
        mine = select(DeviceRow).where(DeviceRow.user_id == user_id)
        async with self._session.begin() as session:
            await session.merge(
                DeviceRow(
                    id=device_id(subscription["endpoint"]),
                    user_id=user_id,
                    subscription=secret,
                    added_at=datetime.now(UTC),
                )
            )
            await session.flush()
            rows = await session.scalars(mine.order_by(DeviceRow.added_at.desc()))
            for old in rows.all()[MAX_DEVICES:]:
                await session.delete(old)

    async def remove_device(self, user_id: str, endpoint: str) -> None:
        async with self._session.begin() as session:
            await session.execute(
                delete(DeviceRow).where(
                    DeviceRow.id == device_id(endpoint), DeviceRow.user_id == user_id
                )
            )

    async def devices(self, user_id: str) -> list[dict]:
        async with self._session() as session:
            rows = await session.scalars(select(DeviceRow).where(DeviceRow.user_id == user_id))
            found = []
            for row in rows:
                try:
                    found.append(json.loads(self._cipher(user_id).decrypt(row.subscription)))
                except InvalidToken:
                    continue  # ENCRYPTION_KEY has changed. The browser signs up again when opened.
            return found

    async def people_with_devices(self) -> set[str]:
        async with self._session() as session:
            return set(await session.scalars(select(DeviceRow.user_id).distinct()))

    # Which server is using a session

    async def take_hold(self, user_id: str, server: str, ask: bool) -> bool:
        """Claims the session. If another server has it, `ask` tells that one to let go."""
        try:
            async with self._session.begin() as session:
                row = await session.get(HoldRow, user_id, with_for_update=True)
                if row is None:
                    session.add(HoldRow(user_id=user_id, server=server, seen=time.time()))
                    return True
                if row.server != server and time.time() - row.seen < HOLD_SECONDS:
                    if ask:
                        row.wanted_by = server
                    return False
                row.server, row.seen, row.wanted_by = server, time.time(), None
                return True
        except IntegrityError:
            return False  # Another server claimed it at the same moment.

    async def keep_holds(self, server: str, user_ids: list[str], busy: set[str]) -> set[str]:
        """Renews this server's holds. Returns the people whose session it must let go of.

        Another server has to wait for those who are `busy`, such as with an upload.
        """
        async with self._session.begin() as session:
            query = select(HoldRow).where(HoldRow.user_id.in_(user_ids)).with_for_update()
            rows = {row.user_id: row for row in await session.scalars(query)}
            leave = set()
            for user_id in user_ids:
                row = rows.get(user_id)
                if row is None or row.server != server:
                    leave.add(user_id)  # Already lost, so using it any longer would end it.
                    continue
                row.seen = time.time()
                if row.wanted_by and user_id not in busy:
                    leave.add(user_id)
            return leave

    async def let_go(self, user_id: str, server: str) -> None:
        """Call only after disconnecting. Hands the session straight to a server waiting for it."""
        async with self._session.begin() as session:
            row = await session.get(HoldRow, user_id, with_for_update=True)
            if row is None or row.server != server:
                return
            if row.wanted_by:
                row.server, row.seen, row.wanted_by = row.wanted_by, time.time(), None
            else:
                await session.delete(row)
