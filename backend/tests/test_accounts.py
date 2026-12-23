import asyncio

import pytest
from pydantic import ValidationError

from app.accounts import AccountStore, Credentials
from app.config import Settings
from scripts.copy_to_database import copy


def make_settings(url, key="k" * 40):
    return Settings(
        _env_file=None,
        session_secret="x" * 40,
        google_client_id="id",
        google_client_secret="secret",
        encryption_key=key,
        database_url=url,
    )


def test_postgres_addresses_get_the_right_driver():
    pasted = "postgresql://postgres.ref:pw@aws-0-x.pooler.supabase.com:5432/postgres"
    assert make_settings(pasted).database == pasted.replace("postgresql", "postgresql+psycopg", 1)
    with pytest.raises(ValidationError, match="Supabase database password"):
        make_settings("postgresql://postgres.ref:[YOUR-PASSWORD]@host/postgres")


def test_copying_keeps_accounts_usable_and_never_overwrites(tmp_path):
    old = make_settings(f"sqlite+aiosqlite:///{tmp_path}/old.db")
    new = make_settings(f"sqlite+aiosqlite:///{tmp_path}/new.db")

    async def run():
        store = AccountStore(old)
        await store.open()
        await store.save("me", Credentials(api_id=1, api_hash="h", session="s"))
        await store.set_bot("me", "a_bot", "A")
        original = await store.get("me")
        await store.close()

        assert await copy(tmp_path / "old.db", new) == (1, 0)
        assert await copy(tmp_path / "old.db", new) == (0, 1)
        store = AccountStore(new)
        assert await store.get("me") == original
        await store.close()

    asyncio.run(run())
