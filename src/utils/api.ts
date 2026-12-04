import type {
  Filters,
  Meta,
  Operator,
  OperatorDetail,
  Recommendation,
  Tariff,
  TariffDetail,
  TariffPageResult,
  TokenResponse,
  User,
} from '../types';
import type { WizardAnswers } from './wizard';
import { readJson } from './storage';

/** Слой доступа к данным. Все данные приходят только с бэкенда (FastAPI + PostgreSQL) по REST API.
 *  Локального JSON больше нет: если бэкенд остановлен, страницы показывают состояние error. */

/** В Docker и в режиме разработки API доступен по тому же адресу через /api (nginx / прокси Vite).
 *  Для отдельного хостинга API адрес задаётся переменной VITE_API_URL. */
export const API_BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;

export const TOKEN_KEY = 'ts.token';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const OFFLINE_MESSAGE =
  'Сервер TariffScope недоступен: бэкенд не запущен или нет связи с ним. Данные о тарифах хранятся в базе данных на сервере, без него их не получить.';

/** Для демонстрации состояния error без остановки сервера: добавьте к адресу страницы ?simulateError=1 */
function errorSimulated(): boolean {
  return new URLSearchParams(window.location.search).has('simulateError');
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
}

function detailMessage(body: unknown): string | null {
  if (!body || typeof body !== 'object' || !('detail' in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => (d as { msg?: string }).msg ?? '').filter(Boolean).join('; ');
  return null;
}

export async function request<T>(path: string, { method = 'GET', body, auth = false }: RequestOptions = {}): Promise<T> {
  if (errorSimulated()) throw new ApiError('Сервер не отвечает (тестовая ошибка ?simulateError=1)', 503);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = readJson<string | null>(TOKEN_KEY, null);
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, 0);
  }

  if (resp.status === 204) return undefined as T;
  // nginx отвечает 502/504, если контейнер backend остановлен
  if (resp.status === 502 || resp.status === 503 || resp.status === 504) {
    throw new ApiError(`${OFFLINE_MESSAGE} (HTTP ${resp.status})`, resp.status);
  }
  let data: unknown = null;
  try {
    data = await resp.json();
  } catch {
    if (resp.ok) throw new ApiError('Сервер вернул ответ не в формате JSON', resp.status);
  }
  if (!resp.ok) throw new ApiError(detailMessage(data) ?? `Ошибка сервера: HTTP ${resp.status}`, resp.status);
  return data as T;
}

/** 404 превращаем в null — страница покажет «не найдено» вместо ошибки. */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

// ---------- Каталог ----------

let operatorsCache: Promise<Operator[]> | null = null;

/** Операторов немного и они редко меняются — запрашиваем один раз за сеанс. */
export function getOperators(): Promise<Operator[]> {
  if (!operatorsCache) {
    operatorsCache = request<Operator[]>('/operators').catch((err) => {
      operatorsCache = null; // при ошибке кнопка «Повторить» запросит заново
      throw err;
    });
  }
  return operatorsCache;
}

export const getMeta = () => request<Meta>('/meta');

export const getOperator = (slug: string) =>
  orNull(request<OperatorDetail>(`/operators/${encodeURIComponent(slug)}`));

export interface TariffQuery extends Partial<Filters> {
  noConstructor?: boolean;
  pageSize?: number;
}

/** Фильтры каталога → параметры запроса GET /api/tariffs (фильтрация и сортировка выполняются в БД). */
export function tariffQueryString(f: TariffQuery): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.operators?.length) p.set('operator', f.operators.join(','));
  if (f.minPrice != null) p.set('minPrice', String(f.minPrice));
  if (f.maxPrice != null) p.set('maxPrice', String(f.maxPrice));
  if (f.minGb != null) p.set('minGb', String(f.minGb));
  if (f.unlimited) p.set('unlimited', 'true');
  if (f.noConstructor) p.set('noConstructor', 'true');
  if (f.sort) p.set('sort', f.sort);
  if (f.page) p.set('page', String(f.page));
  if (f.pageSize) p.set('pageSize', String(f.pageSize));
  return p.toString();
}

export const getTariffs = (f: TariffQuery) => request<TariffPageResult>(`/tariffs?${tariffQueryString(f)}`);

export const getTariff = (id: string) => orNull(request<TariffDetail>(`/tariffs/${encodeURIComponent(id)}`));

export const getTariffsByIds = (ids: string[]) =>
  ids.length ? request<Tariff[]>(`/compare?ids=${ids.map(encodeURIComponent).join(',')}`) : Promise.resolve([]);

export const getRecommendations = (answers: WizardAnswers) =>
  request<Recommendation[]>('/recommendations', { method: 'POST', body: answers });

export const getHealth = () => request<{ status: string; database: string; tariffs: number }>('/health');

// ---------- Вход и избранное (JWT) ----------

export const register = (name: string, email: string, password: string) =>
  request<TokenResponse>('/auth/register', { method: 'POST', body: { name, email, password } });

export const login = (email: string, password: string) =>
  request<TokenResponse>('/auth/login', { method: 'POST', body: { email, password } });

export const getMe = () => request<User>('/auth/me', { auth: true });

export const getFavorites = () => request<Tariff[]>('/favorites', { auth: true });
export const getFavoriteIds = () => request<string[]>('/favorites/ids', { auth: true });
export const addFavorite = (id: string) =>
  request<void>(`/favorites/${encodeURIComponent(id)}`, { method: 'PUT', auth: true });
export const removeFavorite = (id: string) =>
  request<void>(`/favorites/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true });
export const mergeFavorites = (ids: string[]) =>
  request<string[]>('/favorites/merge', { method: 'POST', body: { ids }, auth: true });
