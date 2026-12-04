import { API_BASE, TOKEN_KEY } from './api';
import { readJson } from './storage';

/** Журнал событий интерфейса для продуктовых метрик (таблица events в БД, сводка — GET /api/stats).
 *  Отправка «выстрелил и забыл»: ошибки не мешают работе сайта. */

export type EventType =
  | 'page_view'
  | 'search'
  | 'filter'
  | 'view_tariff'
  | 'compare_add'
  | 'compare_open'
  | 'wizard_complete'
  | 'favorite_add'
  | 'go_to_operator';

function sessionId(): string {
  try {
    let id = window.sessionStorage.getItem('ts.session');
    if (!id) {
      id = Math.random().toString(36).slice(2) + Date.now().toString(36);
      window.sessionStorage.setItem('ts.session', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

export function track(type: EventType, tariffId?: string, payload: Record<string, unknown> = {}): void {
  const token = readJson<string | null>(TOKEN_KEY, null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  fetch(`${API_BASE}/events`, {
    method: 'POST',
    headers,
    keepalive: true, // событие дойдёт, даже если пользователь уходит со страницы (переход к оператору)
    body: JSON.stringify({ type, sessionId: sessionId(), tariffId: tariffId ?? null, payload }),
  }).catch(() => undefined);
}
