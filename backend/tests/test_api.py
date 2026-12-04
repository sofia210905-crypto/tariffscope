"""Автотесты API. Запускаются на SQLite, поэтому PostgreSQL для них не нужен (так их гоняет CI).

Запуск:  cd backend && pytest -q
"""

import os
import tempfile
from pathlib import Path

DB_FILE = Path(tempfile.gettempdir()) / "tariffscope_test.db"
DB_FILE.unlink(missing_ok=True)
os.environ["DATABASE_URL"] = f"sqlite:///{DB_FILE}"
os.environ["LOG_DIR"] = tempfile.gettempdir()

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # with — чтобы выполнился lifespan: создание таблиц и seed
        yield c


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["tariffs"] > 0


def test_meta_and_operators(client):
    meta = client.get("/api/meta").json()
    assert meta["tariffsCount"] >= 40
    ops = client.get("/api/operators").json()
    slugs = {o["slug"] for o in ops}
    assert {"mts", "beeline", "megafon", "t2", "yota"} <= slugs
    letai = next(o for o in ops if o["slug"] == "letai")
    assert letai["tariffsCount"] == 0  # пустое состояние на странице оператора


def test_catalog_filters_sort_pagination(client):
    page = client.get("/api/tariffs", params={"pageSize": 5}).json()
    assert len(page["items"]) == 5 and page["total"] >= 40 and page["pages"] >= 8
    prices = [t["priceMonthly"] for t in page["items"]]
    assert prices == sorted(prices)

    t2 = client.get("/api/tariffs", params={"operator": "t2", "minGb": 20, "pageSize": 100}).json()
    assert t2["total"] > 0
    assert all(t["operator"] == "t2" for t in t2["items"])
    assert all(t["internetUnlimited"] or (t["internetGb"] or 0) >= 20 for t in t2["items"])

    cheap = client.get("/api/tariffs", params={"maxPrice": 500, "sort": "price_desc", "pageSize": 100}).json()
    assert all(t["priceMonthly"] <= 500 for t in cheap["items"])

    assert client.get("/api/tariffs", params={"sort": "nope"}).status_code == 422
    empty = client.get("/api/tariffs", params={"q": "zzzz-nothing"}).json()
    assert empty["total"] == 0 and empty["items"] == []


def test_tariff_detail_and_404(client):
    first = client.get("/api/tariffs", params={"pageSize": 1}).json()["items"][0]
    detail = client.get(f"/api/tariffs/{first['id']}").json()
    assert detail["tariff"]["id"] == first["id"]
    assert len(detail["priceHistory"]) >= 1
    assert client.get("/api/tariffs/unknown-id").status_code == 404
    assert client.get("/api/operators/unknown").status_code == 404


def test_compare_keeps_order(client):
    items = client.get("/api/tariffs", params={"pageSize": 3}).json()["items"]
    ids = [items[2]["id"], items[0]["id"]]
    got = client.get("/api/compare", params={"ids": ",".join(ids + ["missing"])}).json()
    assert [t["id"] for t in got] == ids


def test_recommendations(client):
    recs = client.post("/api/recommendations", json={"internet": "mid", "calls": "few", "budget": 800}).json()
    assert 1 <= len(recs) <= 3
    assert recs[0]["score"] >= recs[-1]["score"]


def test_auth_and_favorites(client):
    assert client.get("/api/favorites").status_code == 401
    reg = client.post("/api/auth/register", json={"name": "Тест", "email": "Test@Example.ru", "password": "secret1"})
    assert reg.status_code == 201
    token = reg.json()["accessToken"]
    assert client.post("/api/auth/register", json={"name": "Тест", "email": "test@example.ru", "password": "secret1"}).status_code == 409
    assert client.post("/api/auth/login", json={"email": "test@example.ru", "password": "wrong"}).status_code == 401
    login = client.post("/api/auth/login", json={"email": "test@example.ru", "password": "secret1"})
    assert login.status_code == 200

    h = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/auth/me", headers=h).json()["email"] == "test@example.ru"
    tid = client.get("/api/tariffs", params={"pageSize": 1}).json()["items"][0]["id"]
    assert client.put(f"/api/favorites/{tid}", headers=h).status_code == 204
    assert client.get("/api/favorites/ids", headers=h).json() == [tid]
    assert [t["id"] for t in client.get("/api/favorites", headers=h).json()] == [tid]
    assert client.delete(f"/api/favorites/{tid}", headers=h).status_code == 204
    assert client.get("/api/favorites/ids", headers=h).json() == []
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer bad"}).status_code == 401


def test_events_and_stats(client):
    tid = client.get("/api/tariffs", params={"pageSize": 1}).json()["items"][0]["id"]
    for t in ("page_view", "view_tariff", "go_to_operator"):
        assert client.post("/api/events", json={"type": t, "sessionId": "s1", "tariffId": tid}).status_code == 204
    assert client.post("/api/events", json={"type": "hack"}).status_code == 422
    stats = client.get("/api/stats").json()
    assert stats["sessions"] >= 1
    assert stats["outboundCtr"] == 1.0
    assert stats["topViewed"][0]["id"] == tid
