"""Stores each person's Telegram connection, with the credentials encrypted."""

import base64
import hashlib
import hmac
from datetime import UTC, datetime

from cryptography.fernet import Fernet, InvalidToken
from pydantic import BaseModel
from sqlalchemy import DateTime, String, Text, delete, make_url, text, update
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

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


async def create_tables(engine: AsyncEngine) -> None:
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
        if engine.dialect.name == "postgresql":
            # Supabase can publish tables through its web API. With row level security and no
            # policies, that API sees nothing, while this server, as the owner, is unaffected.
            await connection.execute(
                text(f"ALTER TABLE {AccountRow.__tablename__} ENABLE ROW LEVEL SECURITY")
            )


class AccountStore:
    def __init__(self, settings: Settings) -> None:
        self._engine = make_engine(settings.database)
        self._session = async_sessionmaker(self._engine, expire_on_commit=False)
        self._key = settings.encryption_key.get_secret_value().encode()

    def _cipher(self, user_id: str) -> Fernet:
        """A key per person, so one person's stored value is useless under another's id."""
        key = hmac.new(self._key, user_id.encode(), hashlib.sha256).digest()
        return Fernet(base64.urlsafe_b64encode(key))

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
        """Replaces any earlier connection. The bot is chosen afterwards."""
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
