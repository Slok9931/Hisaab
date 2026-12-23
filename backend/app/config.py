from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    public_url: str = "http://localhost:5173"
    session_secret: SecretStr = Field(min_length=32)

    google_client_id: str = Field(min_length=1)
    google_client_secret: SecretStr

    # Protects everyone's stored Telegram credentials. Losing it means reconnecting them all.
    encryption_key: SecretStr = Field(min_length=32)
    database_url: SecretStr = SecretStr("sqlite+aiosqlite:///./hisaab.db")

    @field_validator("public_url")
    @classmethod
    def strip_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @field_validator("database_url")
    @classmethod
    def has_password(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value():
            return cls.model_fields["database_url"].default
        if "[YOUR-PASSWORD]" in value.get_secret_value():
            raise ValueError("Replace [YOUR-PASSWORD] with your Supabase database password")
        return value

    @property
    def database(self) -> str:
        """Hosts hand out postgres:// addresses. SQLAlchemy also needs the driver's name."""
        url = self.database_url.get_secret_value()
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url.removeprefix(prefix)
        return url

    @property
    def secure_cookies(self) -> bool:
        return self.public_url.startswith("https://")


@lru_cache
def get_settings() -> Settings:
    return Settings()
