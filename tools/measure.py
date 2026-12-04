"""Замеры производительности и скриншоты для отчёта TariffScope — одной командой.

Запуск (PowerShell или Terminal в PyCharm, из папки tariffscope; нужен запущенный docker compose):

    ..\\tariff_collector\\venv\\Scripts\\python tools\\measure.py --stage 2

Используется Python и Playwright из сборщика tariff_collector (там уже стоит Chromium).
Что делает:
  1. сохраняет состояние контейнеров (docker compose ps, docker stats) и содержимое БД (таблицы, число строк);
  2. собирает фронтенд (npm run build) и считает размер бандла (обычный и gzip);
  3. меряет время ответа API через nginx: 30 запросов на каждый адрес, медиана и 95-й перцентиль;
  4. запускает Lighthouse 3 раза (мобильный профиль, как во вкладке Lighthouse в DevTools), берёт медиану;
     с ключом --baseline то же самое для сохранённой сборки этапа 1 (docs/baseline_stage1_dist);
  5. делает скриншоты всех страниц, Swagger и Adminer (БД) в docs/screens;
  6. останавливает контейнер backend, снимает, как сайт показывает ошибку, и запускает его обратно;
  7. с ключом --renders считает ре-рендеры в сценарии каталога (сам запускает npm run dev).
Результаты: docs/measure/stage<N>.json и текстовые файлы рядом.
"""

from __future__ import annotations

import argparse
import gzip
import http.server
import json
import os
import re
import shutil
import socket
import statistics
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MEASURE = ROOT / "docs" / "measure"
SCREENS = ROOT / "docs" / "screens"
SITE = "http://localhost:8080"
API = "http://localhost:8080/api"
SWAGGER = "http://localhost:8000/docs"
ADMINER = "http://localhost:8081"
DEV = "http://localhost:5173"
IS_WIN = os.name == "nt"

TEST_USER = {"name": "Проверка", "email": "measure@tariffscope.test", "password": "measure123"}


def log(msg: str) -> None:
    print(f"[{datetime.now():%H:%M:%S}] {msg}", flush=True)


def run(cmd: str, timeout: int = 600, cwd: Path = ROOT) -> str:
    """Команда оболочки; возвращает stdout+stderr (ошибка не прерывает замеры)."""
    try:
        res = subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, timeout=timeout, encoding="utf-8", errors="replace")
        return (res.stdout or "") + (res.stderr or "")
    except subprocess.TimeoutExpired:
        return f"TIMEOUT: {cmd}"


def http_json(url: str, method: str = "GET", body: dict | None = None, token: str | None = None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read()
        return resp.status, dict(resp.headers), (json.loads(raw) if raw else None)


def wait_http(url: str, seconds: int = 60) -> bool:
    for _ in range(seconds):
        try:
            urllib.request.urlopen(url, timeout=2)
            return True
        except Exception:  # noqa: BLE001
            time.sleep(1)
    return False


# ---------- 1. Контейнеры и БД ----------

DB_SQL = r"""
SELECT 'operators' AS table, count(*) FROM operators
UNION ALL SELECT 'tariffs', count(*) FROM tariffs
UNION ALL SELECT 'tariff_discounts', count(*) FROM tariff_discounts
UNION ALL SELECT 'tariff_price_history', count(*) FROM tariff_price_history
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'favorites', count(*) FROM favorites
UNION ALL SELECT 'events', count(*) FROM events;
SELECT o.name AS operator, count(t.id) AS tariffs, min(t.price_monthly) FILTER (WHERE t.price_monthly > 0) AS min_rub,
       round(avg(t.price_monthly) FILTER (WHERE t.price_monthly > 0), 2) AS avg_rub
FROM operators o LEFT JOIN tariffs t ON t.operator_id = o.id GROUP BY o.id, o.name ORDER BY o.id;
SELECT type, count(*) FROM events GROUP BY type ORDER BY 2 DESC;
"""


def docker_and_db() -> dict:
    log("Контейнеры и база данных")
    out = {}
    out["compose_ps"] = run("docker compose ps")
    out["docker_stats"] = run('docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}"')
    out["images"] = run('docker compose images')
    psql = "docker compose exec -T db psql -U tariffscope -d tariffscope"
    out["tables"] = run(f'{psql} -c "\\dt+"')
    out["columns_tariffs"] = run(f'{psql} -c "\\d tariffs"')
    sql_file = MEASURE / "_db.sql"
    sql_file.write_text(DB_SQL, encoding="utf-8")
    out["counts"] = run(f"{psql} < \"{sql_file}\"")
    sql_file.unlink(missing_ok=True)
    out["db_size"] = run(f"{psql} -c \"SELECT pg_size_pretty(pg_database_size('tariffscope'));\"")
    # автотесты бэкенда: в одноразовом контейнере с подключённой папкой backend (тесты идут на SQLite)
    log("Автотесты бэкенда (pytest) в контейнере")
    backend_dir = str(ROOT / "backend")
    out["pytest"] = run(
        f'docker compose run --rm --no-deps -e DATABASE_URL=sqlite:////tmp/t.db -v "{backend_dir}:/src" -w /src '
        f'backend sh -c "pip install -q pytest==8.3.4 httpx==0.28.1 ruff==0.8.4 && ruff check app tests; pytest -q -p no:cacheprovider"',
        timeout=600,
    )
    log("  " + (out["pytest"].strip().splitlines() or ["нет вывода"])[-1])
    (MEASURE / "docker_db.txt").write_text("\n\n".join(f"=== {k} ===\n{v}" for k, v in out.items()), encoding="utf-8")
    return out


# ---------- 2. Бандл ----------


def bundle(skip_build: bool) -> dict:
    if not skip_build:
        log("Сборка фронтенда: npm run build")
        out = run("npm run build", timeout=600)
        (MEASURE / "build_log.txt").write_text(out, encoding="utf-8")
    dist = ROOT / "dist"
    return bundle_of(dist)


def bundle_of(dist: Path) -> dict:
    html = (dist / "index.html").read_text(encoding="utf-8")
    entry = re.findall(r'src="/assets/([^"]+\.js)"', html)
    files = []
    for f in sorted((dist / "assets").glob("*")):
        raw = f.read_bytes()
        files.append({"file": f.name, "kb": round(len(raw) / 1024, 2), "gzip_kb": round(len(gzip.compress(raw, 9)) / 1024, 2)})
    js = [f for f in files if f["file"].endswith(".js")]
    css = [f for f in files if f["file"].endswith(".css")]
    main = [f for f in js if f["file"] in entry] or js[:1]
    preload = re.findall(r'rel="modulepreload"[^>]*href="/assets/([^"]+\.js)"', html)
    initial = [f for f in js if f["file"] in entry or f["file"] in preload]
    return {
        "js_initial_kb": round(sum(f["kb"] for f in initial), 2),
        "js_initial_gzip_kb": round(sum(f["gzip_kb"] for f in initial), 2),
        "files": files,
        "js_total_kb": round(sum(f["kb"] for f in js), 2),
        "js_total_gzip_kb": round(sum(f["gzip_kb"] for f in js), 2),
        "js_entry_kb": main[0]["kb"] if main else None,
        "js_entry_gzip_kb": main[0]["gzip_kb"] if main else None,
        "js_chunks": len(js),
        "css_kb": round(sum(f["kb"] for f in css), 2),
        "css_gzip_kb": round(sum(f["gzip_kb"] for f in css), 2),
    }


# ---------- 3. API ----------


def api_latency(n: int = 30) -> dict:
    log(f"Время ответа API: {n} запросов на адрес")
    _, _, first = http_json(f"{API}/tariffs?pageSize=3")
    tid = first["items"][0]["id"]
    ids = ",".join(t["id"] for t in first["items"])
    endpoints = {
        "GET /api/health": ("GET", "/health", None),
        "GET /api/meta": ("GET", "/meta", None),
        "GET /api/operators": ("GET", "/operators", None),
        "GET /api/tariffs (страница каталога)": ("GET", "/tariffs?pageSize=12", None),
        "GET /api/tariffs (фильтры Т2, 20 ГБ, до 800 ₽)": ("GET", "/tariffs?operator=t2&minGb=20&maxPrice=800&pageSize=12", None),
        "GET /api/tariffs (сортировка цена за 1 ГБ)": ("GET", "/tariffs?sort=gb_price&pageSize=12", None),
        "GET /api/tariffs/{id}": ("GET", f"/tariffs/{tid}", None),
        "GET /api/compare": ("GET", f"/compare?ids={ids}", None),
        "POST /api/recommendations": ("POST", "/recommendations", {"internet": "mid", "calls": "few", "budget": 800}),
    }
    result = {}
    for name, (method, path, body) in endpoints.items():
        total, server, sizes = [], [], []
        for _ in range(n):
            t0 = time.perf_counter()
            data = json.dumps(body).encode() if body else None
            req = urllib.request.Request(API + path, data=data, method=method, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw = resp.read()
                pt = resp.headers.get("X-Process-Time", "0ms").replace("ms", "")
            total.append((time.perf_counter() - t0) * 1000)
            server.append(float(pt))
            sizes.append(len(raw))
        total.sort()
        result[name] = {
            "median_ms": round(statistics.median(total), 1),
            "p95_ms": round(total[int(len(total) * 0.95) - 1], 1),
            "server_median_ms": round(statistics.median(server), 1),
            "size_kb": round(statistics.median(sizes) / 1024, 2),
        }
        log(f"  {name}: медиана {result[name]['median_ms']} мс, p95 {result[name]['p95_ms']} мс")
    return result


# ---------- 4. Lighthouse ----------


def chromium_path() -> str | None:
    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            return p.chromium.executable_path
    except Exception as exc:  # noqa: BLE001
        log(f"Не нашёл Chromium Playwright: {exc}")
        return None


def lighthouse(url: str, runs: int, tag: str, chrome: str | None) -> dict:
    if not shutil.which("npx"):
        return {"error": "npx не найден (нужен Node.js)"}
    reports = []
    for i in range(1, runs + 1):
        out_file = MEASURE / f"lighthouse_{tag}_{i}.json"
        log(f"Lighthouse {tag}: прогон {i}/{runs} ({url})")
        env_chrome = f'--chrome-path="{chrome}" ' if chrome else ""
        cmd = (
            f'npx --yes lighthouse@12 "{url}" --only-categories=performance --output=json '
            f'--output-path="{out_file}" {env_chrome}--chrome-flags="--headless=new --no-sandbox" --quiet'
        )
        out = run(cmd, timeout=300)
        if not out_file.exists():
            log(f"  Lighthouse не сработал: {out[-500:]}")
            continue
        rep = json.loads(out_file.read_text(encoding="utf-8"))
        a = rep["audits"]
        reports.append(
            {
                "performance": round(rep["categories"]["performance"]["score"] * 100),
                "fcp_s": round(a["first-contentful-paint"]["numericValue"] / 1000, 2),
                "lcp_s": round(a["largest-contentful-paint"]["numericValue"] / 1000, 2),
                "tbt_ms": round(a["total-blocking-time"]["numericValue"]),
                "cls": round(a["cumulative-layout-shift"]["numericValue"], 3),
                "si_s": round(a["speed-index"]["numericValue"] / 1000, 2),
                "tti_s": round(a["interactive"]["numericValue"] / 1000, 2),
                "bytes_kb": round(a["total-byte-weight"]["numericValue"] / 1024, 1),
                "requests": len(a.get("network-requests", {}).get("details", {}).get("items", [])),
            }
        )
        log(f"  {reports[-1]}")
    if not reports:
        return {"error": "ни один прогон не удался"}
    med = {k: statistics.median([r[k] for r in reports]) for k in reports[0]}
    return {"runs": reports, "median": med}


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):  # noqa: D401
        pass


def serve_dir(path: Path, port: int) -> http.server.ThreadingHTTPServer:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), partial(_Quiet, directory=str(path)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# ---------- 5–6. Скриншоты, веб-метрики в браузере, демонстрация «без бэкенда» ----------

VITALS_JS = """
() => new Promise((resolve) => {
  const nav = performance.getEntriesByType('navigation')[0];
  const fcp = performance.getEntriesByName('first-contentful-paint')[0];
  let lcp = 0;
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) lcp = e.startTime; })
      .observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) {}
  setTimeout(() => {
    const api = performance.getEntriesByType('resource').filter((r) => r.name.includes('/api/'));
    resolve({
      ttfb_ms: nav ? Math.round(nav.responseStart) : null,
      dom_ms: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
      load_ms: nav ? Math.round(nav.loadEventEnd) : null,
      fcp_ms: fcp ? Math.round(fcp.startTime) : null,
      lcp_ms: Math.round(lcp),
      api_requests: api.length,
      api_max_ms: api.length ? Math.round(Math.max(...api.map((r) => r.duration))) : 0,
      api_kb: Math.round(api.reduce((s, r) => s + (r.transferSize || 0), 0) / 102.4) / 10,
    });
  }, 400);
})
"""


def ensure_user() -> tuple[str, dict]:
    try:
        _, _, body = http_json(f"{API}/auth/register", "POST", TEST_USER)
    except urllib.error.HTTPError:
        _, _, body = http_json(f"{API}/auth/login", "POST", {"email": TEST_USER["email"], "password": TEST_USER["password"]})
    return body["accessToken"], body["user"]


def shoot(page, name: str, full: bool = False) -> None:
    page.screenshot(path=str(SCREENS / f"{name}.png"), full_page=full)
    log(f"  скриншот {name}.png")


def settle(page, selector: str | None = None, timeout: int = 15000) -> None:
    try:
        page.wait_for_load_state("networkidle", timeout=timeout)
        if selector:
            page.wait_for_selector(selector, timeout=timeout)
    except Exception:  # noqa: BLE001
        pass
    page.wait_for_timeout(500)


def browser_part(offline_demo: bool) -> dict:
    from playwright.sync_api import sync_playwright

    log("Скриншоты и метрики в браузере (Playwright)")
    token, user = ensure_user()
    _, _, cat = http_json(f"{API}/tariffs?pageSize=12&sort=gb_desc")
    ids = [t["id"] for t in cat["items"]]
    for tid in ids[:2]:
        http_json(f"{API}/favorites/{tid}", "PUT", token=token)
    vitals = {}

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1366, "height": 860}, locale="ru-RU", device_scale_factor=1)
        page = ctx.new_page()

        pages = [
            ("01_home", "/", ".tariff-card", True),
            ("02_catalog", "/tariffs", ".tariff-card", False),
            ("03_catalog_filtered", "/tariffs?operator=t2&minGb=20&maxPrice=800", ".tariff-card", False),
            ("04_catalog_empty", "/tariffs?q=zzzz", ".state-empty", False),
            ("05_tariff", f"/tariffs/{ids[0]}", ".detail", True),
            ("06_operators", "/operators", ".op-card", False),
            ("07_operator_mts", "/operators/mts", ".tariff-card", False),
            ("08_operator_letai_empty", "/operators/letai", ".state-empty", False),
            ("09_compare", f"/compare?ids={','.join(ids[:3])}", "table.compare", True),
            ("10_login", "/login", "form", False),
            ("11_register", "/register", "form", False),
            ("12_not_found", "/no-such-page", "main", False),
            ("13_error_simulated", "/tariffs?simulateError=1", ".state-error", False),
        ]
        for name, path, sel, full in pages:
            page.goto(SITE + path)
            settle(page, sel)
            vitals[path] = page.evaluate(VITALS_JS)
            shoot(page, name, full)

        # скелетоны (loading): в отдельной вкладке задерживаем ответы API на 3 с
        slow = ctx.new_page()
        slow.add_init_script(
            "const f = window.fetch; window.fetch = (...a) => new Promise((r) => setTimeout(() => r(f(...a)), 3000));"
        )
        slow.goto(SITE + "/tariffs")
        slow.wait_for_timeout(700)
        shoot(slow, "14_loading_skeletons")
        slow.close()

        # мастер подбора: три ответа
        page.goto(SITE + "/wizard")
        settle(page, ".option")
        for label in ("Средне", "Почти не звоню", "До 800 ₽"):
            page.get_by_role("button", name=re.compile(label)).first.click()
            page.wait_for_timeout(250)
        settle(page, ".tariff-card")
        shoot(page, "15_wizard_result", True)

        # избранное вошедшего пользователя: токен JWT кладём так же, как это делает сайт после входа
        page.goto(SITE + "/")
        page.evaluate(
            "([t, u]) => { localStorage.setItem('ts.token', JSON.stringify(t)); localStorage.setItem('ts.user', JSON.stringify(u)); }",
            [token, user],
        )
        page.goto(SITE + "/favorites")
        settle(page, ".tariff-card")
        shoot(page, "16_favorites")

        # Swagger UI бэкенда
        page.goto(SWAGGER)
        settle(page, ".opblock")
        shoot(page, "17_swagger", True)
        page.goto(f"{API}/health")
        shoot(page, "18_api_health")

        # Adminer: просмотр БД
        try:
            page.goto(ADMINER)
            settle(page, "input[name='auth[username]']")
            page.select_option("select[name='auth[driver]']", "pgsql")
            page.fill("input[name='auth[server]']", "db")
            page.fill("input[name='auth[username]']", "tariffscope")
            page.fill("input[name='auth[password]']", "tariffscope")
            page.fill("input[name='auth[db]']", "tariffscope")
            page.click("input[type='submit']")
            settle(page)
            base = f"{ADMINER}/?pgsql=db&username=tariffscope&db=tariffscope&ns=public"
            for name, suffix, full in (
                ("19_db_tables", "", True),
                ("20_db_tariffs_rows", "&select=tariffs", False),
                ("21_db_tariffs_structure", "&table=tariffs", True),
                ("22_db_schema", "&schema=", True),
                ("23_db_events", "&select=events", False),
                ("24_db_users", "&select=users", False),
            ):
                page.goto(base + suffix)
                settle(page)
                shoot(page, name, full)
        except Exception as exc:  # noqa: BLE001
            log(f"  Adminer: не получилось ({exc})")

        # без бэкенда сайт не работает: останавливаем контейнер backend
        if offline_demo:
            log("Останавливаю backend: docker compose stop backend")
            run("docker compose stop backend", timeout=120)
            time.sleep(3)
            for name, path in (("25_offline_home", "/"), ("26_offline_catalog", "/tariffs"), ("27_offline_tariff", f"/tariffs/{ids[0]}")):
                page.goto(SITE + path)
                settle(page, ".state-error")
                page.wait_for_timeout(1200)
                shoot(page, name, name == "25_offline_home")
            try:
                page.goto(f"{API}/health")
                shoot(page, "28_offline_api_502")
            except Exception:  # noqa: BLE001
                pass
            log("Запускаю backend обратно: docker compose start backend")
            run("docker compose start backend", timeout=120)
            ok = wait_http(f"{API}/health", 90)
            log(f"  backend {'снова работает' if ok else 'НЕ ответил за 90 с'}")
            page.goto(SITE + "/tariffs")
            settle(page, ".tariff-card")
            shoot(page, "29_online_again")

        browser.close()
    return vitals


# ---------- 7. Ре-рендеры (режим разработки) ----------


def renders(runs: int = 3) -> dict:
    from playwright.sync_api import sync_playwright

    log("Ре-рендеры: запускаю npm run dev")
    proc = subprocess.Popen("npm run dev", shell=True, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not wait_http(DEV, 90):
            return {"error": "dev-сервер не запустился"}
        results = []
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for i in range(runs):
                ctx = browser.new_context(viewport={"width": 1366, "height": 860})
                page = ctx.new_page()
                page.goto(DEV + "/tariffs?debug=1")
                settle(page, ".tariff-card")
                page.wait_for_timeout(800)
                page.click(".render-stats button")
                page.wait_for_timeout(400)
                page.locator("label.check", has_text="Т2").locator("input").click()
                settle(page, ".tariff-card")
                page.get_by_role("button", name="20 ГБ", exact=True).click()
                settle(page, ".tariff-card")
                price = page.locator("input[placeholder='5000']")
                price.fill("800")
                price.press("Enter")
                settle(page, ".tariff-card")
                for _ in range(2):
                    page.get_by_role("button", name="Сравнить", exact=True).first.click()
                    page.wait_for_timeout(300)
                page.wait_for_timeout(900)
                spans = page.locator(".render-stats span").all_inner_texts()
                nums = [int(re.sub(r"\D", "", s)) for s in spans]
                results.append({"commits": nums[0], "cards": nums[1]})
                log(f"  прогон {i + 1}: коммиты {nums[0]}, рендеры TariffCard {nums[1]}")
                if i == 0:
                    shoot(page, "30_render_stats")
                ctx.close()
            browser.close()
        return {
            "runs": results,
            "median": {k: statistics.median([r[k] for r in results]) for k in ("commits", "cards")},
        }
    finally:
        if IS_WIN:
            subprocess.run(f"taskkill /T /F /PID {proc.pid}", shell=True, capture_output=True)
        else:
            proc.terminate()


# ---------- main ----------


def free_port(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def main() -> None:
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")  # кириллица в консоли Windows
    except Exception:  # noqa: BLE001
        pass
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--stage", type=int, required=True, help="номер этапа в таблице метрик")
    ap.add_argument("--label", default="", help="что добавлено на этапе")
    ap.add_argument("--runs", type=int, default=3, help="прогонов Lighthouse")
    ap.add_argument("--baseline", action="store_true", help="перемерить и сборку этапа 1 (docs/baseline_stage1_dist)")
    ap.add_argument("--renders", action="store_true", help="посчитать ре-рендеры (запускает npm run dev)")
    ap.add_argument("--no-offline", action="store_true", help="не останавливать backend для демонстрации")
    ap.add_argument("--no-build", action="store_true", help="не пересобирать dist")
    ap.add_argument("--no-screens", action="store_true", help="без скриншотов")
    ap.add_argument("--only-renders", action="store_true", help="только пересчитать ре-рендеры и дописать в stage<N>.json")
    args = ap.parse_args()
    if args.only_renders:
        out = MEASURE / f"stage{args.stage}.json"
        report = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {"stage": args.stage}
        report["renders"] = renders()
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        log(f"Готово: ре-рендеры записаны в {out.relative_to(ROOT)}")
        return

    MEASURE.mkdir(parents=True, exist_ok=True)
    SCREENS.mkdir(parents=True, exist_ok=True)
    if not wait_http(f"{API}/health", 5):
        sys.exit("Сайт или API не отвечают на http://localhost:8080. Сначала: docker compose up --build -d")

    report: dict = {"stage": args.stage, "label": args.label, "date": datetime.now().isoformat(timespec="seconds")}
    report["docker_db"] = docker_and_db()
    report["bundle"] = bundle(args.no_build)
    log(f"Бандл: JS {report['bundle']['js_total_kb']} КБ (gzip {report['bundle']['js_total_gzip_kb']}), "
        f"чанков {report['bundle']['js_chunks']}")
    report["api"] = api_latency()

    chrome = chromium_path()
    report["lighthouse_home"] = lighthouse(f"{SITE}/", args.runs, f"stage{args.stage}_home", chrome)
    report["lighthouse_catalog"] = lighthouse(f"{SITE}/tariffs", args.runs, f"stage{args.stage}_catalog", chrome)
    if args.baseline:
        base = ROOT / "docs" / "baseline_stage1_dist"
        if base.exists() and free_port(4174):
            server = serve_dir(base, 4174)
            report["baseline_stage1"] = {
                "bundle": bundle_of(base),
                "lighthouse_home": lighthouse("http://localhost:4174/", args.runs, "stage1_home", chrome),
            }
            server.shutdown()

    if not args.no_screens:
        report["browser_vitals"] = browser_part(offline_demo=not args.no_offline)
    if args.renders:
        report["renders"] = renders()

    out = MEASURE / f"stage{args.stage}.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    log(f"Готово: {out.relative_to(ROOT)} и скриншоты в docs/screens")


if __name__ == "__main__":
    main()
