"""Схемы запросов и ответов API (Pydantic). Поля в JSON — в camelCase, как в типах фронтенда (src/types.ts)."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class OperatorOut(ApiModel):
    slug: str
    name: str
    color: str
    website: str
    description: str


class OperatorWithStats(OperatorOut):
    tariffs_count: int = 0
    min_price_monthly: float | None = None


class DiscountOut(ApiModel):
    price: float
    condition: str
    details: str = ""


class TariffOut(ApiModel):
    id: str
    external_id: str
    operator: str
    name: str
    price: float
    period: str
    price_monthly: float
    price_old: float | None = None
    internet_gb: float | None = None
    internet_unlimited: bool
    minutes: float | None = None
    minutes_unlimited: bool
    sms: float | None = None
    sms_unlimited: bool
    is_constructor: bool
    category: str
    url: str
    collected_at: str
    discounts: list[DiscountOut] = []


class TariffPage(ApiModel):
    items: list[TariffOut]
    total: int
    page: int
    pages: int
    page_size: int


class PricePoint(ApiModel):
    date: str
    price: float
    price_monthly: float


class TariffDetail(ApiModel):
    tariff: TariffOut
    operator: OperatorOut
    price_history: list[PricePoint]
    similar: list[TariffOut]


class OperatorDetail(ApiModel):
    operator: OperatorOut
    tariffs: list[TariffOut]


class Meta(ApiModel):
    updated_at: str | None
    region: str
    tariffs_count: int
    operators_count: int


class Health(ApiModel):
    status: str
    database: str
    tariffs: int
    version: str


# ---------- Авторизация ----------


class RegisterIn(ApiModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)


class LoginIn(ApiModel):
    email: str
    password: str


class UserOut(ApiModel):
    id: int
    name: str
    email: str


class TokenOut(ApiModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Подбор тарифа ----------


class WizardIn(ApiModel):
    internet: Literal["low", "mid", "high", "unlim"] = "mid"
    calls: Literal["few", "mid", "many"] = "few"
    budget: int | None = None
    operator: str | None = None
    limit: int = Field(default=3, ge=1, le=10)


class Recommendation(ApiModel):
    tariff: TariffOut
    score: float
    reasons: list[str]


# ---------- События и статистика ----------

EventType = Literal[
    "page_view",
    "search",
    "filter",
    "view_tariff",
    "compare_add",
    "compare_open",
    "wizard_complete",
    "favorite_add",
    "go_to_operator",
]


class EventIn(ApiModel):
    type: EventType
    session_id: str = Field(default="", max_length=64)
    tariff_id: str | None = None
    payload: dict = {}


class TopTariff(ApiModel):
    id: str
    name: str
    operator: str
    views: int


class Stats(ApiModel):
    sessions: int
    events_by_type: dict[str, int]
    wizard_completion_rate: float | None
    compare_rate: float | None
    outbound_ctr: float | None
    top_viewed: list[TopTariff]
    users: int
    favorites: int
