"""События интерфейса и продуктовые метрики, которые из них считаются (см. аналитический обзор в отчёте)."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Event, Favorite, Tariff, User
from ..schemas import EventIn, Stats, TopTariff
from ..security import optional_user

router = APIRouter(prefix="/api", tags=["Аналитика"])


@router.post("/events", status_code=status.HTTP_204_NO_CONTENT, summary="Записать событие интерфейса")
def add_event(body: EventIn, user: User | None = Depends(optional_user), db: Session = Depends(get_db)):
    tariff_id = body.tariff_id if body.tariff_id and db.get(Tariff, body.tariff_id) else None
    db.add(
        Event(
            type=body.type,
            session_id=body.session_id,
            user_id=user.id if user else None,
            tariff_id=tariff_id,
            payload=body.payload,
        )
    )
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _sessions_with(db: Session, event_type: str) -> int:
    return db.scalar(select(func.count(distinct(Event.session_id))).where(Event.type == event_type)) or 0


def _rate(part: int, whole: int) -> float | None:
    return round(part / whole, 3) if whole else None


@router.get("/stats", response_model=Stats, summary="Продуктовые метрики по журналу событий")
def stats(db: Session = Depends(get_db)):
    by_type = dict(db.execute(select(Event.type, func.count()).group_by(Event.type)).all())
    sessions = db.scalar(select(func.count(distinct(Event.session_id)))) or 0
    top = db.execute(
        select(Tariff.id, Tariff.name, Tariff.operator_id, func.count(Event.id).label("views"))
        .join(Event, Event.tariff_id == Tariff.id)
        .where(Event.type == "view_tariff")
        .group_by(Tariff.id, Tariff.name, Tariff.operator_id)
        .order_by(func.count(Event.id).desc())
        .limit(5)
    ).all()
    slugs = {t.id: t.operator.slug for t in db.scalars(select(Tariff).where(Tariff.id.in_([r[0] for r in top])))}
    viewers = _sessions_with(db, "view_tariff")
    return Stats(
        sessions=sessions,
        events_by_type=by_type,
        # доля сессий, где мастер подбора дошёл до результата, от всех сессий
        wizard_completion_rate=_rate(_sessions_with(db, "wizard_complete"), sessions),
        # доля сессий, где открыли таблицу сравнения
        compare_rate=_rate(_sessions_with(db, "compare_open"), sessions),
        # «конверсия» сайта-агрегатора: переходы к оператору на сессию, где смотрели тарифы
        outbound_ctr=_rate(_sessions_with(db, "go_to_operator"), viewers),
        top_viewed=[TopTariff(id=r[0], name=r[1], operator=slugs.get(r[0], ""), views=r[3]) for r in top],
        users=db.scalar(select(func.count(User.id))) or 0,
        favorites=db.scalar(select(func.count()).select_from(Favorite)) or 0,
    )
