"""Мастер подбора: правила и баллы (перенесено с фронтенда на сервер).

Чем меньше «недобор» по интернету и минутам и чем дешевле тариф, тем выше балл.
В ВКР эти правила заменят многокритериальные методы (МАИ, TOPSIS) и модель машинного обучения —
поэтому расчёт сразу живёт на бэкенде, а не в браузере.
"""

import math

from ..models import Tariff
from ..schemas import Recommendation, WizardIn
from .tariffs import to_tariff_out

INTERNET_NEED = {"low": 10, "mid": 30, "high": 50, "unlim": math.inf}
CALLS_NEED = {"few": 100, "mid": 400, "many": 1000}


def _rub(value: float) -> str:
    return f"{round(value):,}".replace(",", " ") + " ₽"


def _fmt(value: float) -> str:
    return f"{value:g}".replace(".", ",")


def score_tariff(t: Tariff, a: WizardIn) -> tuple[float, list[str]]:
    need_gb = INTERNET_NEED[a.internet]
    need_min = CALLS_NEED[a.calls]
    price = float(t.price_monthly)
    reasons: list[str] = []
    score = 100.0

    gb = math.inf if t.internet_unlimited else float(t.internet_gb or 0)
    if gb >= need_gb:
        reasons.append("безлимитный интернет" if t.internet_unlimited else f"хватит интернета: {_fmt(gb)} ГБ")
    else:
        lack = 1 if need_gb == math.inf else (need_gb - gb) / need_gb
        score -= 40 * lack + (20 if need_gb == math.inf else 0)

    minutes = math.inf if t.minutes_unlimited else float(t.minutes or 0)
    if minutes >= need_min:
        reasons.append(f"достаточно минут: {'безлимит' if t.minutes_unlimited else _fmt(minutes)}")
    else:
        score -= 30 * ((need_min - minutes) / need_min)

    if a.budget is not None:
        if price <= a.budget:
            reasons.append(f"в бюджете: {_rub(price)} в месяц")
        else:
            score -= 50 * ((price - a.budget) / a.budget) + 10

    # при прочих равных дешевле — лучше
    score -= price / 100
    if t.discounts:
        reasons.append("есть скидка или абонемент")
    return round(score, 1), reasons


def recommend(tariffs: list[Tariff], a: WizardIn) -> list[Recommendation]:
    candidates = [
        t
        for t in tariffs
        if float(t.price_monthly) > 0 and not t.is_constructor and (not a.operator or t.operator.slug == a.operator)
    ]
    scored = []
    for t in candidates:
        score, reasons = score_tariff(t, a)
        scored.append(Recommendation(tariff=to_tariff_out(t), score=score, reasons=reasons))
    scored.sort(key=lambda r: (-r.score, r.tariff.price_monthly))
    return scored[: a.limit]
