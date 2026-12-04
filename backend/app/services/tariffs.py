"""Работа с тарифами: фильтры, сортировка и пагинация на стороне БД, преобразование в схемы API."""

import math
from collections.abc import Sequence

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from ..models import Operator, Tariff
from ..schemas import DiscountOut, OperatorOut, TariffOut

SORTS = {"price_asc", "price_desc", "gb_price", "gb_desc", "minutes_desc"}
UNLIMITED = 10**9  # «бесконечность» для сортировки безлимитных тарифов


def _num(value) -> float | None:
    return None if value is None else float(value)


def to_tariff_out(t: Tariff) -> TariffOut:
    return TariffOut(
        id=t.id,
        external_id=t.external_id,
        operator=t.operator.slug,
        name=t.name,
        price=float(t.price_value),
        period=t.price_period,
        price_monthly=float(t.price_monthly),
        price_old=_num(t.price_old),
        internet_gb=_num(t.internet_gb),
        internet_unlimited=t.internet_unlimited,
        minutes=_num(t.minutes),
        minutes_unlimited=t.minutes_unlimited,
        sms=_num(t.sms),
        sms_unlimited=t.sms_unlimited,
        is_constructor=t.is_constructor,
        category=t.category,
        url=t.source_url,
        collected_at=t.collected_at.isoformat(),
        discounts=[DiscountOut(price=float(d.price), condition=d.condition, details=d.details) for d in t.discounts],
    )


def to_operator_out(o: Operator) -> OperatorOut:
    return OperatorOut(slug=o.slug, name=o.name, color=o.color, website=o.website, description=o.description)


def base_query() -> Select:
    """Активные тарифы мобильной связи вместе с оператором и скидками (без N+1 запросов)."""
    return (
        select(Tariff)
        .join(Tariff.operator)
        .where(Tariff.is_active.is_(True), Tariff.category == "mobile")
        .options(selectinload(Tariff.operator), selectinload(Tariff.discounts))
    )


def apply_filters(
    stmt: Select,
    *,
    q: str | None = None,
    operators: Sequence[str] = (),
    min_price: float | None = None,
    max_price: float | None = None,
    min_gb: float | None = None,
    unlimited: bool = False,
    no_constructor: bool = False,
) -> Select:
    if q:
        stmt = stmt.where(Tariff.name.ilike(f"%{q.strip()}%"))
    if operators:
        stmt = stmt.where(Operator.slug.in_(list(operators)))
    if min_price is not None:
        stmt = stmt.where(Tariff.price_monthly >= min_price)
    if max_price is not None:
        stmt = stmt.where(Tariff.price_monthly <= max_price)
    if min_gb is not None:
        stmt = stmt.where(or_(Tariff.internet_unlimited.is_(True), func.coalesce(Tariff.internet_gb, 0) >= min_gb))
    if unlimited:
        stmt = stmt.where(Tariff.internet_unlimited.is_(True))
    if no_constructor:
        stmt = stmt.where(Tariff.is_constructor.is_(False), Tariff.price_monthly > 0)
    return stmt


def apply_sort(stmt: Select, sort: str) -> Select:
    gb = case((Tariff.internet_unlimited.is_(True), UNLIMITED), else_=func.coalesce(Tariff.internet_gb, 0))
    minutes = case((Tariff.minutes_unlimited.is_(True), UNLIMITED), else_=func.coalesce(Tariff.minutes, 0))
    if sort == "price_desc":
        return stmt.order_by(Tariff.price_monthly.desc(), Tariff.id)
    if sort == "gb_desc":
        return stmt.order_by(gb.desc(), Tariff.price_monthly, Tariff.id)
    if sort == "minutes_desc":
        return stmt.order_by(minutes.desc(), Tariff.price_monthly, Tariff.id)
    if sort == "gb_price":
        # сначала тарифы с пакетом ГБ по цене гигабайта, затем безлимитные, в конце — без интернета
        has_pack = and_(
            Tariff.internet_unlimited.is_(False), func.coalesce(Tariff.internet_gb, 0) > 0, Tariff.price_monthly > 0
        )
        rank = case((has_pack, 0), (Tariff.internet_unlimited.is_(True), 1), else_=2)
        per_gb = case((has_pack, Tariff.price_monthly / Tariff.internet_gb), else_=0)
        return stmt.order_by(rank, per_gb, Tariff.price_monthly, Tariff.id)
    return stmt.order_by(Tariff.price_monthly, Tariff.id)


def paginate(db: Session, stmt: Select, page: int, page_size: int) -> tuple[list[Tariff], int, int, int]:
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    pages = max(1, math.ceil(total / page_size))
    page = min(max(1, page), pages)
    items = list(db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).unique())
    return items, total, page, pages


def similar_tariffs(db: Session, tariff: Tariff, limit: int = 3) -> list[Tariff]:
    """Похожие по цене: в пределах ±20 % (но не меньше ±150 ₽) от цены в месяц."""
    price = float(tariff.price_monthly)
    delta = max(150.0, price * 0.2)
    stmt = (
        base_query()
        .where(Tariff.id != tariff.id, Tariff.price_monthly > 0)
        .where(Tariff.price_monthly.between(price - delta, price + delta))
        .order_by(func.abs(Tariff.price_monthly - price), Tariff.id)
        .limit(limit)
    )
    return list(db.scalars(stmt).unique())
