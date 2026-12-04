# TariffScope

Веб-приложение для сравнения и подбора тарифов мобильной связи (Республика Татарстан).
Курсовая работа по дисциплине «Разработка пользовательского интерфейса».

Состав: фронтенд **React 18 + Vite + TypeScript**, бэкенд **Python FastAPI**, база данных **PostgreSQL 16**,
всё запускается в **Docker** (4 контейнера). Данные о тарифах сайт получает только через REST API —
без бэкенда страницы показывают «Сервер TariffScope недоступен».

## Запуск всего проекта (Docker)

```
docker compose up --build -d     # первый запуск — 3–5 минут (скачиваются образы)
docker compose ps                # 4 контейнера: db, backend, frontend, adminer
```

| Адрес | Что там |
| --- | --- |
| http://localhost:8080 | сайт (nginx отдаёт сборку React и проксирует `/api` на бэкенд) |
| http://localhost:8000/docs | документация API (Swagger UI) |
| http://localhost:8081 | Adminer — просмотр БД: система PostgreSQL, сервер `db`, пользователь, пароль и БД — `tariffscope` |
| localhost:5433 | PostgreSQL для внешних программ (DBeaver, PyCharm Database) |

Демонстрация «без бэкенда не работает»:

```
docker compose stop backend      # сайт: «Сервер недоступен», в подвале красная точка
docker compose start backend     # «Повторить» — данные снова загружаются из БД
```

Остановить всё: `docker compose down` (данные БД сохраняются в томе `pgdata`; `down -v` — удалить и их).

## Режим разработки

```
docker compose up -d db backend  # БД и API в Docker
npm install
npm run dev                      # http://localhost:5173, запросы /api проксируются на localhost:8000
npm run typecheck
cd backend && pip install -r requirements-dev.txt && pytest -q   # тесты API (на SQLite)
```

## Обновление данных

Сборщик `tariff_collector` после запуска пишет `backend/seed/tariffs.json`. Загрузить в БД:

```
docker compose exec backend python -m app.seed
```

Новые тарифы добавляются, изменившиеся цены пишутся в `tariff_price_history`, пропавшие тарифы помечаются неактивными.

## REST API

| Метод и адрес | Назначение |
| --- | --- |
| `GET /api/health` | состояние API и БД |
| `GET /api/meta` | дата обновления, регион, число тарифов |
| `GET /api/operators` | операторы с числом тарифов и минимальной ценой |
| `GET /api/operators/{slug}` | оператор и его тарифы |
| `GET /api/tariffs?q=&operator=&minPrice=&maxPrice=&minGb=&unlimited=&sort=&page=&pageSize=` | каталог: фильтры, сортировка, пагинация на сервере |
| `GET /api/tariffs/{id}` | тариф, история цены, похожие |
| `GET /api/compare?ids=a,b,c` | тарифы для сравнения |
| `POST /api/recommendations` | мастер подбора (баллы считает сервер) |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` | регистрация, вход (JWT), профиль |
| `GET /api/favorites`, `GET /api/favorites/ids`, `PUT/DELETE /api/favorites/{id}`, `POST /api/favorites/merge` | избранное (нужен токен) |
| `POST /api/events`, `GET /api/stats` | журнал событий интерфейса и продуктовые метрики |

## Страницы (react-router-dom)

| Адрес | Страница |
| --- | --- |
| `/` | Главная: поиск, быстрые фильтры, доступные тарифы, операторы |
| `/tariffs` | Каталог: фильтры и сортировка (сохраняются в адресе), пагинация |
| `/tariffs/:id` | Тариф (динамический путь); неизвестный id → «Тариф не найден» |
| `/operators` | Список операторов |
| `/operators/:slug` | Оператор (динамический путь); у «Летай» — пустое состояние |
| `/compare?ids=…` | Сравнение 2–4 тарифов, лучшие значения подсвечены |
| `/wizard` | Мастер подбора из 3 вопросов |
| `/favorites` | Избранное (только после входа) |
| `/login`, `/register` | Вход и регистрация с проверкой полей |
| `*` | Страница 404 |

## Состояния данных

- **loading** — скелетоны карточек, пока сервер не ответил;
- **error** — сообщение и кнопка «Повторить» (сервер остановлен или `?simulateError=1`);
- **empty** — пустой результат с действием: «Сбросить фильтры», «Перейти в каталог».

## Структура

```
src/            фронтенд: components, context, hooks, pages, utils, styles
backend/app/    бэкенд: main (FastAPI), models (таблицы), schemas, routers (маршруты API), services, security (JWT)
backend/seed/   tariffs.json — выгрузка сборщика, ею заполняется пустая БД
backend/tests/  автотесты API (pytest)
tools/          measure.py — замеры метрик и скриншоты для отчёта
docs/           результаты замеров и скриншоты
Dockerfile, nginx.conf, docker-compose.yml, .github/workflows/ci.yml
```

## Замеры

```
..\tariff_collector\venv\Scripts\python tools\measure.py --stage 2 --baseline --renders
```

Результаты — `docs/measure/stage2.json`, скриншоты — `docs/screens`. Таблица — `METRICS.md`.
