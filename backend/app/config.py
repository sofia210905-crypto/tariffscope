"""Настройки бэкенда. Все значения берутся из переменных окружения (их задаёт docker-compose.yml)."""

import os
from dataclasses import dataclass, field
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def _db_url(value: str) -> str:
    """Хостинги (Render и др.) выдают адрес вида postgres://… или postgresql://…,
    а SQLAlchemy с драйвером psycopg 3 ждёт postgresql+psycopg://…"""
    for prefix in ("postgres://", "postgresql://"):
        if value.startswith(prefix):
            return "postgresql+psycopg://" + value[len(prefix):]
    return value


@dataclass(frozen=True)
class Settings:
    # строка подключения к PostgreSQL; для тестов подставляется SQLite
    database_url: str = _db_url(
        os.getenv("DATABASE_URL", "postgresql+psycopg://tariffscope:tariffscope@localhost:5433/tariffscope")
    )
    # секрет для подписи JWT; в docker-compose задаётся своим значением
    jwt_secret: str = os.getenv("JWT_SECRET", "dev-secret-change-me")
    jwt_algorithm: str = "HS256"
    jwt_ttl_hours: int = int(os.getenv("JWT_TTL_HOURS", "168"))  # 7 дней
    # адреса фронтенда, которым разрешено обращаться к API (CORS)
    cors_origins: list[str] = field(
        default_factory=lambda: _list(
            os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173,http://localhost:8080")
        )
    )
    # файл с тарифами, которым заполняется пустая БД при первом запуске
    seed_file: Path = Path(os.getenv("SEED_FILE", str(BASE_DIR / "seed" / "tariffs.json")))
    log_dir: Path = Path(os.getenv("LOG_DIR", str(BASE_DIR / "logs")))
    region: str = "Республика Татарстан"


settings = Settings()
