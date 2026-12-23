"""Copies connected accounts from the local SQLite file into DATABASE_URL.

Run from the backend folder: python -m scripts.copy_to_database [file]

Credentials are copied still encrypted, so the new server needs the same ENCRYPTION_KEY.
Accounts already in the new database are left alone, and the local file is not changed.
"""

import asyncio
import sys
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.accounts import AccountRow, AccountStore, create_tables, make_engine
from app.config import Settings


async def copy(source: Path, settings: Settings) -> tuple[int, int]:
    """Returns how many accounts were copied and skipped."""
    old, new = make_engine(f"sqlite+aiosqlite:///{source}"), make_engine(settings.database)
    store = AccountStore(settings)
    copied = skipped = 0
    try:
        async with async_sessionmaker(old)() as session:
            rows = (await session.scalars(select(AccountRow))).all()
        await create_tables(new)
        async with async_sessionmaker(new).begin() as session:
            for row in rows:
                if await session.get(AccountRow, row.user_id):
                    skipped += 1
                    continue
                columns = AccountRow.__table__.columns.keys()
                session.add(AccountRow(**{name: getattr(row, name) for name in columns}))
                copied += 1
        for row in rows:
            if await store.get(row.user_id) is None:
                raise SystemExit("Copied, but ENCRYPTION_KEY can't open the accounts. Check it.")
    finally:
        await old.dispose()
        await new.dispose()
        await store.close()
    return copied, skipped


if __name__ == "__main__":
    file = Path(sys.argv[1] if len(sys.argv) > 1 else "hisaab.db")
    target = Settings()
    if not file.is_file():
        raise SystemExit(f"There is no file called {file}")
    if target.database.startswith("sqlite"):
        raise SystemExit("Set DATABASE_URL in .env to your Supabase address first")
    done, existing = asyncio.run(copy(file, target))
    print(f"Copied {done}. Already there: {existing}.")
