from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    public_url: str = "http://localhost:5173"
    session_secret: SecretStr = Field(min_length=32)

    google_client_id: str = Field(min_length=1)
    google_client_secret: SecretStr
    allowed_emails: str = Field(min_length=3)

    telegram_api_id: int
    telegram_api_hash: SecretStr
    telegram_session: SecretStr
    telegram_bot_username: str = Field(min_length=3)

    @field_validator("public_url")
    @classmethod
    def strip_slash(cls, value: str) -> str:
        return value.rstrip("/")

    @property
    def allowed_email_set(self) -> frozenset[str]:
        return frozenset(e.strip().lower() for e in self.allowed_emails.split(",") if e.strip())

    @property
    def secure_cookies(self) -> bool:
        return self.public_url.startswith("https://")


@lru_cache
def get_settings() -> Settings:
    return Settings()
