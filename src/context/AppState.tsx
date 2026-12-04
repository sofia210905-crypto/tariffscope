import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { TokenResponse, User } from '../types';
import * as api from '../utils/api';
import { ApiError, TOKEN_KEY } from '../utils/api';
import { readJson, removeKey, writeJson } from '../utils/storage';
import { track } from '../utils/track';

/** Общее состояние приложения: вход, избранное, список сравнения.
 *  Три отдельных контекста — чтобы изменение сравнения не перерисовывало всё, что зависит от входа.
 *  Вход — JWT от бэкенда; избранное вошедшего пользователя хранится в БД (таблица favorites),
 *  у гостя — в localStorage и переносится в аккаунт после входа. Сравнение — только на устройстве. */

export const MAX_COMPARE = 4;

// ---------- Вход (JWT) ----------

interface AuthCtx {
  user: User | null;
  /** Возвращают текст ошибки или null при успехе. */
  login: (email: string, password: string) => Promise<string | null>;
  register: (name: string, email: string, password: string) => Promise<string | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthCtx | null>(null);

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Не удалось выполнить запрос';
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() =>
    readJson<string | null>(TOKEN_KEY, null) ? readJson<User | null>('ts.user', null) : null,
  );

  const logout = useCallback(() => {
    removeKey(TOKEN_KEY);
    removeKey('ts.user');
    setUser(null);
  }, []);

  // при открытии сайта проверяем, что сохранённый токен ещё действует
  useEffect(() => {
    if (!readJson<string | null>(TOKEN_KEY, null)) return;
    api.getMe().then(
      (me) => {
        writeJson('ts.user', me);
        setUser(me);
      },
      (err) => {
        if (err instanceof ApiError && err.status === 401) logout();
      },
    );
  }, [logout]);

  const accept = useCallback((resp: TokenResponse) => {
    writeJson(TOKEN_KEY, resp.accessToken);
    writeJson('ts.user', resp.user);
    setUser(resp.user);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        accept(await api.login(email.trim().toLowerCase(), password));
        return null;
      } catch (err) {
        return errorText(err);
      }
    },
    [accept],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        accept(await api.register(name.trim(), email.trim().toLowerCase(), password));
        return null;
      } catch (err) {
        return errorText(err);
      }
    },
    [accept],
  );

  const value = useMemo<AuthCtx>(() => ({ user, login, register, logout }), [user, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------- Избранное ----------

interface FavoritesCtx {
  ids: string[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
}

const FavoritesContext = createContext<FavoritesCtx | null>(null);
const GUEST_KEY = 'ts.favorites';

function FavoritesProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const user = auth?.user ?? null;
  const [ids, setIds] = useState<string[]>(() => (user ? [] : readJson<string[]>(GUEST_KEY, [])));

  // после входа: переносим избранное гостя в аккаунт и загружаем список с сервера
  useEffect(() => {
    if (!user) {
      setIds(readJson<string[]>(GUEST_KEY, []));
      return;
    }
    let cancelled = false;
    const guest = readJson<string[]>(GUEST_KEY, []);
    (guest.length ? api.mergeFavorites(guest) : api.getFavoriteIds()).then(
      (server) => {
        if (cancelled) return;
        removeKey(GUEST_KEY);
        setIds(server);
      },
      (err) => {
        if (err instanceof ApiError && err.status === 401) auth?.logout();
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.email]);

  // текущий список в ref: побочные действия (запрос к API, событие) выполняются вне setState,
  // иначе в StrictMode они бы срабатывали дважды
  const idsRef = useRef(ids);
  idsRef.current = ids;

  const toggle = useCallback(
    (id: string) => {
      const prev = idsRef.current;
      const adding = !prev.includes(id);
      const next = adding ? [...prev, id] : prev.filter((x) => x !== id);
      idsRef.current = next;
      setIds(next);
      if (adding) track('favorite_add', id);
      if (!user) {
        writeJson(GUEST_KEY, next);
        return;
      }
      // сердечко меняется сразу, а если сервер ответил ошибкой — возвращаем как было
      (adding ? api.addFavorite(id) : api.removeFavorite(id)).catch(() =>
        setIds((cur) => (adding ? cur.filter((x) => x !== id) : cur.includes(id) ? cur : [...cur, id])),
      );
    },
    [user],
  );

  const value = useMemo<FavoritesCtx>(() => ({ ids, has: (id) => ids.includes(id), toggle }), [ids, toggle]);
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

// ---------- Сравнение ----------

interface CompareCtx {
  ids: string[];
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  isFull: boolean;
}

const CompareContext = createContext<CompareCtx | null>(null);

function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(() => readJson<string[]>('ts.compare', []));

  const save = useCallback((next: string[]) => {
    writeJson('ts.compare', next);
    return next;
  }, []);

  const toggle = useCallback(
    (id: string) =>
      setIds((prev) => {
        if (prev.includes(id)) return save(prev.filter((x) => x !== id));
        if (prev.length >= MAX_COMPARE) return prev;
        return save([...prev, id]);
      }),
    [save],
  );
  const remove = useCallback((id: string) => setIds((prev) => save(prev.filter((x) => x !== id))), [save]);
  const clear = useCallback(() => setIds(save([])), [save]);

  const value = useMemo<CompareCtx>(
    () => ({ ids, has: (id) => ids.includes(id), toggle, remove, clear, isFull: ids.length >= MAX_COMPARE }),
    [ids, toggle, remove, clear],
  );
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

// ---------- Общий провайдер и хуки ----------

export function AppStateProvider({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <FavoritesProvider>
        <CompareProvider>{children}</CompareProvider>
      </FavoritesProvider>
    </AuthProvider>
  );
}

function useRequired<T>(ctx: T | null, name: string): T {
  if (!ctx) throw new Error(`${name} используется вне AppStateProvider`);
  return ctx;
}

export const useCompare = () => useRequired(useContext(CompareContext), 'useCompare');
export const useFavorites = () => useRequired(useContext(FavoritesContext), 'useFavorites');
export const useAuth = () => useRequired(useContext(AuthContext), 'useAuth');
