"""Точка входа бэкенда TariffScope (FastAPI).

Документация API открывается в браузере: http://localhost:8000/docs (Swagger UI).
"""

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from . import __version__
from .config import settings
from .database import Base, SessionLocal, engine, wait_for_db
from .routers import auth, catalog, events, favorites, health
from .seed import seed_if_empty


def setup_logging() -> None:
    handlers: list[logging.Handler] = [logging.StreamHandler()]
    try:
        settings.log_dir.mkdir(parents=True, exist_ok=True)
        handlers.append(logging.FileHandler(settings.log_dir / "backend.log", encoding="utf-8"))
    except OSError:
        pass
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s", handlers=handlers)


setup_logging()
log = logging.getLogger("tariffscope")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    wait_for_db()
    Base.metadata.create_all(engine)  # создаёт таблицы, если их ещё нет
    with SessionLocal() as db:
        seed_if_empty(db)
    log.info("TariffScope API %s запущен, БД: %s", __version__, engine.url.render_as_string(hide_password=True))
    yield


app = FastAPI(
    title="TariffScope API",
    version=__version__,
    description="REST API для сравнения и подбора тарифов мобильной связи (Республика Татарстан).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def timing(request: Request, call_next):
    """Время обработки каждого запроса: в заголовок X-Process-Time и в журнал (для таблицы метрик)."""
    start = time.perf_counter()
    response = await call_next(request)
    ms = (time.perf_counter() - start) * 1000
    response.headers["X-Process-Time"] = f"{ms:.1f}ms"
    if request.url.path.startswith("/api"):
        log.info("%s %s %s %.1fms", request.method, request.url.path, response.status_code, ms)
    return response


for r in (health.router, catalog.router, auth.router, favorites.router, events.router):
    app.include_router(r)
