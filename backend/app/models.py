"""Таблицы базы данных (ORM-модели SQLAlchemy).

Схема рассчитана и на курсовую, и на ВКР: у тарифа хранится цена как у оператора (price_value + price_period)
и приведённая к месяцу (price_monthly), история цен лежит в отдельной таблице, а события пользователей
(просмотры, сравнения, переходы на сайт оператора) — в таблице events для продуктовой аналитики.
"""

from datetime import date, datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Operator(Base):
    __tablename__ = "operators"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(64))
    color: Mapped[str] = mapped_column(String(16), default="#888888")
    website: Mapped[str] = mapped_column(String(255), default="")
    description: Mapped[str] = mapped_column(Text, default="")

    tariffs: Mapped[list["Tariff"]] = relationship(back_populates="operator")


class Tariff(Base):
    __tablename__ = "tariffs"
    __table_args__ = (
        UniqueConstraint("operator_id", "external_id", name="uq_tariff_operator_external"),
        Index("ix_tariffs_price_monthly", "price_monthly"),
    )

    # постоянный id тарифа на сайте (хэш от оператора и external_id, его формирует сборщик)
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(128))
    name: Mapped[str] = mapped_column(String(128))
    category: Mapped[str] = mapped_column(String(16), default="mobile")
    price_value: Mapped[float] = mapped_column(Numeric(10, 2))
    price_period: Mapped[str] = mapped_column(String(10), default="month")
    price_monthly: Mapped[float] = mapped_column(Numeric(10, 2))
    price_old: Mapped[float | None] = mapped_column(Numeric(10, 2), nullable=True)
    internet_gb: Mapped[float | None] = mapped_column(Numeric(8, 2), nullable=True)
    internet_unlimited: Mapped[bool] = mapped_column(Boolean, default=False)
    minutes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    minutes_unlimited: Mapped[bool] = mapped_column(Boolean, default=False)
    sms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    sms_unlimited: Mapped[bool] = mapped_column(Boolean, default=False)
    is_constructor: Mapped[bool] = mapped_column(Boolean, default=False)
    source_url: Mapped[str] = mapped_column(String(512), default="")
    collected_at: Mapped[date] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    operator: Mapped[Operator] = relationship(back_populates="tariffs")
    discounts: Mapped[list["TariffDiscount"]] = relationship(
        back_populates="tariff", cascade="all, delete-orphan", order_by="TariffDiscount.id"
    )
    price_history: Mapped[list["TariffPriceHistory"]] = relationship(
        back_populates="tariff", cascade="all, delete-orphan", order_by="TariffPriceHistory.recorded_at"
    )


class TariffDiscount(Base):
    """Скидка или абонемент: цена и условие (например, «-20% с картой МТС Деньги», «абонемент на 90 дней»)."""

    __tablename__ = "tariff_discounts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tariff_id: Mapped[str] = mapped_column(ForeignKey("tariffs.id", ondelete="CASCADE"), index=True)
    price: Mapped[float] = mapped_column(Numeric(10, 2))
    condition: Mapped[str] = mapped_column(String(255))
    details: Mapped[str] = mapped_column(Text, default="")

    tariff: Mapped[Tariff] = relationship(back_populates="discounts")


class TariffPriceHistory(Base):
    """Замер цены тарифа на дату. Новая строка появляется, когда сборщик видит другую цену."""

    __tablename__ = "tariff_price_history"
    __table_args__ = (UniqueConstraint("tariff_id", "recorded_at", name="uq_price_history_day"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    tariff_id: Mapped[str] = mapped_column(ForeignKey("tariffs.id", ondelete="CASCADE"), index=True)
    price_value: Mapped[float] = mapped_column(Numeric(10, 2))
    price_monthly: Mapped[float] = mapped_column(Numeric(10, 2))
    recorded_at: Mapped[date] = mapped_column(Date)

    tariff: Mapped[Tariff] = relationship(back_populates="price_history")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    favorites: Mapped[list["Favorite"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Favorite(Base):
    __tablename__ = "favorites"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    tariff_id: Mapped[str] = mapped_column(ForeignKey("tariffs.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="favorites")
    tariff: Mapped[Tariff] = relationship()


class Event(Base):
    """Событие интерфейса для продуктовых метрик: просмотр тарифа, сравнение, подбор, переход к оператору."""

    __tablename__ = "events"
    __table_args__ = (Index("ix_events_type_created", "type", "created_at"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    type: Mapped[str] = mapped_column(String(32))
    session_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    tariff_id: Mapped[str | None] = mapped_column(ForeignKey("tariffs.id", ondelete="SET NULL"), nullable=True)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
