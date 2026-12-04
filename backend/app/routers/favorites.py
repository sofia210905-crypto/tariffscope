"""Избранное пользователя. Все маршруты требуют JWT."""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Favorite, Tariff, User
from ..schemas import TariffOut
from ..security import current_user
from ..services import tariffs as svc

router = APIRouter(prefix="/api/favorites", tags=["Избранное"])


class IdsIn(BaseModel):
    ids: list[str]


def _ids(db: Session, user: User) -> list[str]:
    return list(db.scalars(select(Favorite.tariff_id).where(Favorite.user_id == user.id).order_by(Favorite.created_at)))


@router.get("", response_model=list[TariffOut], summary="Избранные тарифы")
def list_favorites(user: User = Depends(current_user), db: Session = Depends(get_db)):
    stmt = svc.base_query().join(Favorite, Favorite.tariff_id == Tariff.id).where(Favorite.user_id == user.id)
    return [svc.to_tariff_out(t) for t in db.scalars(stmt.order_by(Favorite.created_at)).unique()]


@router.get("/ids", response_model=list[str], summary="Только id избранных (для сердечек на карточках)")
def favorite_ids(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _ids(db, user)


@router.post("/merge", response_model=list[str], summary="Перенести избранное гостя в аккаунт после входа")
def merge(body: IdsIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    have = set(_ids(db, user))
    existing = set(db.scalars(select(Tariff.id).where(Tariff.id.in_(body.ids))))
    for tid in body.ids:
        if tid in existing and tid not in have:
            db.add(Favorite(user_id=user.id, tariff_id=tid))
            have.add(tid)
    db.commit()
    return _ids(db, user)


@router.put("/{tariff_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Добавить тариф в избранное")
def add(tariff_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if db.get(Tariff, tariff_id) is None:
        raise HTTPException(404, "Тариф не найден")
    if db.get(Favorite, (user.id, tariff_id)) is None:
        db.add(Favorite(user_id=user.id, tariff_id=tariff_id))
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{tariff_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Убрать тариф из избранного")
def remove(tariff_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    fav = db.get(Favorite, (user.id, tariff_id))
    if fav is not None:
        db.delete(fav)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
