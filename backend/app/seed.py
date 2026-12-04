"""Загрузка тарифов в БД из выгрузки сборщика (tariffs.json).

Работает как «upsert»: новый тариф добавляется, существующий обновляется, а если цена изменилась —
в tariff_price_history пишется новая точка. Тарифы, которых нет в выгрузке, помечаются неактивными
(оператор убрал их из продажи), но не удаляются — история цен сохраняется для ВКР.

Запуск вручную внутри контейнера:  python -m app.seed /app/seed/tariffs.json
"""

import json
import logging
import sys
from datetime import date
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import settings
from .database import SessionLocal
from .models import Operator, Tariff, TariffDiscount, TariffPriceHistory

log = logging.getLogger("tariffscope.seed")


def _int(v) -> int | None:
    return None if v is None else int(round(float(v)))


def load_catalog(db: Session, data: dict) -> dict[str, int]:
    stats = {"operators": 0, "added": 0, "updated": 0, "price_changed": 0, "deactivated": 0}

    ops: dict[str, Operator] = {o.slug: o for o in db.scalars(select(Operator))}
    for o in data.get("operators", []):
        op = ops.get(o["slug"])
        if op is None:
            op = Operator(slug=o["slug"])
            db.add(op)
            ops[o["slug"]] = op
        op.name, op.color = o["name"], o.get("color", "#888888")
        op.website, op.description = o.get("website", ""), o.get("description", "")
        stats["operators"] += 1
    db.flush()

    seen: set[str] = set()
    for t in data.get("tariffs", []):
        op = ops.get(t["operator"])
        if op is None:
            log.warning("Пропущен тариф %s: неизвестный оператор %s", t.get("name"), t["operator"])
            continue
        collected = date.fromisoformat(t.get("collectedAt") or data.get("updatedAt") or date.today().isoformat())
        row = db.get(Tariff, t["id"])
        is_new = row is None
        if is_new:
            row = Tariff(id=t["id"], operator_id=op.id)
            db.add(row)
        old_price = None if is_new else float(row.price_value)

        row.operator_id = op.id
        row.external_id = t["externalId"]
        row.name = t["name"]
        row.category = t.get("category", "mobile")
        row.price_value = t["price"]
        row.price_period = t.get("period", "month")
        row.price_monthly = t["priceMonthly"]
        row.price_old = t.get("priceOld")
        row.internet_gb = t.get("internetGb")
        row.internet_unlimited = bool(t.get("internetUnlimited"))
        row.minutes = _int(t.get("minutes"))
        row.minutes_unlimited = bool(t.get("minutesUnlimited"))
        row.sms = _int(t.get("sms"))
        row.sms_unlimited = bool(t.get("smsUnlimited"))
        row.is_constructor = bool(t.get("isConstructor"))
        row.source_url = t.get("url", "")
        row.collected_at = collected
        row.is_active = True

        row.discounts = [
            TariffDiscount(price=d["price"], condition=d.get("condition", ""), details=d.get("details", ""))
            for d in t.get("discounts", [])
        ]

        if is_new or old_price != float(t["price"]):
            exists = db.scalar(
                select(TariffPriceHistory).where(
                    TariffPriceHistory.tariff_id == row.id, TariffPriceHistory.recorded_at == collected
                )
            )
            if exists is None:
                row.price_history.append(
                    TariffPriceHistory(price_value=t["price"], price_monthly=t["priceMonthly"], recorded_at=collected)
                )
            if not is_new:
                stats["price_changed"] += 1
        stats["added" if is_new else "updated"] += 1
        seen.add(row.id)

    for row in db.scalars(select(Tariff).where(Tariff.is_active.is_(True))):
        if row.id not in seen:
            row.is_active = False
            stats["deactivated"] += 1
    db.commit()
    return stats


def seed_if_empty(db: Session, path: Path | None = None) -> dict[str, int] | None:
    """При первом запуске (пустая таблица тарифов) заполняем БД из seed-файла."""
    if (db.scalar(select(func.count(Tariff.id))) or 0) > 0:
        return None
    path = path or settings.seed_file
    if not path.exists():
        log.warning("Seed-файл не найден: %s — БД останется пустой", path)
        return None
    stats = load_catalog(db, json.loads(path.read_text(encoding="utf-8")))
    log.info("БД заполнена из %s: %s", path.name, stats)
    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    file = Path(sys.argv[1]) if len(sys.argv) > 1 else settings.seed_file
    with SessionLocal() as session:
        print(load_catalog(session, json.loads(file.read_text(encoding="utf-8"))))
