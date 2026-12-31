import secrets
from functools import lru_cache
from pathlib import Path

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Restaurant SaaS"
    environment: str = "development"
    mongo_url: str = "mongodb://127.0.0.1:27018"
    mongo_db: str = "restaurant_saas"
    cors_origins: list[str] = ["http://localhost:5173"]

    jwt_secret: str = ""
    access_token_minutes: int = 15
    session_days: int = 30
    upload_dir: Path = Path(__file__).resolve().parents[2] / "uploads"

    @property
    def is_development(self) -> bool:
        return self.environment == "development"

    @model_validator(mode="after")
    def check_secret(self):
        if len(self.jwt_secret) < 32:
            if not self.is_development:
                raise ValueError("JWT_SECRET must be at least 32 characters outside development")
            # A throwaway key: nothing secret is written in the code.
            self.jwt_secret = secrets.token_hex(32)
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
