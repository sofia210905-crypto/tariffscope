"""Публичные маршруты каталога: тарифы, операторы, сравнение, подбор, сведения о данных."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import Operator, Tariff
from ..schemas import (
    Meta,
    OperatorDetail,
    OperatorWithStats,
    PricePoint,
    Recommendation,
    TariffDetail,
    TariffOut,
    TariffPage,
    WizardIn,
)
from ..services import recommend as rec
from ..services import tariffs as svc

router = APIRouter(prefix="/api", tags=["Каталог"])


@router.get("/meta", response_model=Meta, summary="Дата обновления данных и объём каталога")
def meta(db: Session = Depends(get_db)):
    active = (Tariff.is_active.is_(True), Tariff.category == "mobile")
    updated = db.scalar(select(func.max(Tariff.collected_at)).where(*active))
    return Meta(
        updated_at=updated.isoformat() if updated else None,
        region=settings.region,
        tariffs_count=db.scalar(select(func.count(Tariff.id)).where(*active)) or 0,
        operators_count=db.scalar(select(func.count(Operator.id))) or 0,
    )


@router.get("/operators", response_model=list[OperatorWithStats], summary="Операторы с числом тарифов и минимальной ценой")
def list_operators(db: Session = Depends(get_db)):
    counts = (
        select(
            Tariff.operator_id,
            func.count(Tariff.id).label("cnt"),
            func.min(Tariff.price_monthly).filter(Tariff.price_monthly > 0).label("min_price"),
        )
        .where(Tariff.is_active.is_(True), Tariff.category == "mobile")
        .group_by(Tariff.operator_id)
        .subquery()
    )
    rows = db.execute(
        select(Operator, counts.c.cnt, counts.c.min_price)
        .outerjoin(counts, counts.c.operator_id == Operator.id)
        .order_by(Operator.id)
    ).all()
    return [
        OperatorWithStats(
            **svc.to_operator_out(op).model_dump(),
            tariffs_count=cnt or 0,
            min_price_monthly=float(min_price) if min_price is not None else None,
        )
        for op, cnt, min_price in rows
    ]


@router.get("/operators/{slug}", response_model=OperatorDetail, summary="Оператор и все его тарифы")
def get_operator(slug: str, db: Session = Depends(get_db)):
    op = db.scalar(select(Operator).where(Operator.slug == slug))
    if op is None:
        raise HTTPException(404, "Оператор не найден")
    stmt = svc.apply_sort(svc.base_query().where(Tariff.operator_id == op.id), "price_asc")
    return OperatorDetail(operator=svc.to_operator_out(op), tariffs=[svc.to_tariff_out(t) for t in db.scalars(stmt).unique()])


@router.get("/tariffs", response_model=TariffPage, summary="Каталог: фильтры, сортировка и пагинация на сервере")
def list_tariffs(
    q: str | None = Query(None, description="Поиск по названию"),
    operator: str | None = Query(None, description="Операторы через запятую: mts,t2"),
    min_price: float | None = Query(None, alias="minPrice", ge=0),
    max_price: float | None = Query(None, alias="maxPrice", ge=0),
    min_gb: float | None = Query(None, alias="minGb", ge=0),
    unlimited: bool = Query(False, description="Только безлимитный интернет"),
    no_constructor: bool = Query(False, alias="noConstructor", description="Без конструкторов и тарифов за 0 ₽"),
    sort: str = Query("price_asc", description="price_asc | price_desc | gb_price | gb_desc | minutes_desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, alias="pageSize", ge=1, le=100),
    db: Session = Depends(get_db),
):
    if sort not in svc.SORTS:
        raise HTTPException(422, f"Неизвестная сортировка: {sort}")
    stmt = svc.apply_filters(
        svc.base_query(),
        q=q,
        operators=[s for s in (operator or "").split(",") if s],
        min_price=min_price,
        max_price=max_price,
        min_gb=min_gb,
        unlimited=unlimited,
        no_constructor=no_constructor,
    )
    items, total, page, pages = svc.paginate(db, svc.apply_sort(stmt, sort), page, page_size)
    return TariffPage(items=[svc.to_tariff_out(t) for t in items], total=total, page=page, pages=pages, page_size=page_size)


@router.get("/compare", response_model=list[TariffOut], summary="Тарифы для сравнения в заданном порядке (до 4)")
def compare(ids: str = Query(..., description="id тарифов через запятую"), db: Session = Depends(get_db)):
    wanted = [i for i in ids.split(",") if i][:4]
    found = {t.id: t for t in db.scalars(svc.base_query().where(Tariff.id.in_(wanted))).unique()}
    return [svc.to_tariff_out(found[i]) for i in wanted if i in found]


@router.get("/tariffs/{tariff_id}", response_model=TariffDetail, summary="Карточка тарифа с историей цены и похожими")
def get_tariff(tariff_id: str, db: Session = Depends(get_db)):
    t = db.scalar(svc.base_query().where(Tariff.id == tariff_id))
    if t is None:
        raise HTTPException(404, "Тариф не найден")
    return TariffDetail(
        tariff=svc.to_tariff_out(t),
        operator=svc.to_operator_out(t.operator),
        price_history=[
            PricePoint(date=p.recorded_at.isoformat(), price=float(p.price_value), price_monthly=float(p.price_monthly))
            for p in t.price_history
        ],
        similar=[svc.to_tariff_out(s) for s in svc.similar_tariffs(db, t)],
    )


@router.post("/recommendations", response_model=list[Recommendation], summary="Мастер подбора: топ тарифов по ответам")
def recommendations(answers: WizardIn, db: Session = Depends(get_db)):
    return rec.recommend(list(db.scalars(svc.base_query()).unique()), answers)
