"""Проверка работоспособности: отвечает ли сервер и доступна ли база данных."""

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from .. import __version__
from ..database import get_db
from ..models import Tariff

router = APIRouter(prefix="/api", tags=["Служебное"])


@router.get("/health", summary="Состояние API и базы данных")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        count = db.scalar(select(func.count(Tariff.id))) or 0
    except Exception as exc:  # noqa: BLE001
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": f"error: {exc.__class__.__name__}", "tariffs": 0, "version": __version__},
        )
    return {"status": "ok", "database": "ok", "tariffs": count, "version": __version__}
