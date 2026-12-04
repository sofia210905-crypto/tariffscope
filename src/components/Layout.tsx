import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth, useCompare, useFavorites } from '../context/AppState';
import { getHealth } from '../utils/api';
import { track } from '../utils/track';
import { CompareBar } from './CompareBar';

const navClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'nav-link is-active' : 'nav-link');

function Header() {
  const { user, logout } = useAuth();
  const compare = useCompare();
  const favorites = useFavorites();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  // закрываем мобильное меню при переходе на другую страницу
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="header">
      <div className="container header-inner">
        <Link to="/" className="logo" aria-label="TariffScope — на главную">
          <span className="logo-mark" aria-hidden="true">T</span>
          TariffScope
        </Link>

        <button
          type="button"
          className="burger"
          aria-expanded={open}
          aria-controls="main-nav"
          aria-label="Меню"
          onClick={() => setOpen((v) => !v)}
        >
          ☰
        </button>

        <nav id="main-nav" className={`nav ${open ? 'is-open' : ''}`}>
          <NavLink to="/tariffs" className={navClass}>
            Каталог
          </NavLink>
          <NavLink to="/operators" className={navClass}>
            Операторы
          </NavLink>
          <NavLink to="/wizard" className={navClass}>
            Подбор
          </NavLink>
          <NavLink to="/compare" className={navClass}>
            Сравнение{compare.ids.length > 0 && <span className="count">{compare.ids.length}</span>}
          </NavLink>
          <NavLink to="/favorites" className={navClass}>
            Избранное{favorites.ids.length > 0 && <span className="count">{favorites.ids.length}</span>}
          </NavLink>
          {user ? (
            <span className="nav-user">
              <span className="avatar" aria-hidden="true">{user.name.slice(0, 1).toUpperCase()}</span>
              <button type="button" className="link-btn" onClick={logout}>
                Выйти
              </button>
            </span>
          ) : (
            <NavLink to="/login" className="btn btn-sm btn-primary">
              Войти
            </NavLink>
          )}
        </nav>
      </div>
    </header>
  );
}

type ApiState = { kind: 'checking' } | { kind: 'ok'; tariffs: number } | { kind: 'down' };

/** Индикатор связи с сервером: раз в 30 секунд опрашивает GET /api/health (API + база данных). */
function ApiStatus() {
  const [state, setState] = useState<ApiState>({ kind: 'checking' });
  useEffect(() => {
    let alive = true;
    const check = () =>
      getHealth().then(
        (h) => alive && setState({ kind: 'ok', tariffs: h.tariffs }),
        () => alive && setState({ kind: 'down' }),
      );
    void check();
    const timer = setInterval(check, 30_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  const text =
    state.kind === 'ok'
      ? `Сервер и база данных работают · ${state.tariffs} тарифов в БД`
      : state.kind === 'down'
        ? 'Сервер недоступен — данные не загружаются'
        : 'Проверяем связь с сервером…';
  return (
    <span className={`api-status api-${state.kind}`} role="status">
      <span className="api-dot" aria-hidden="true" />
      {text}
    </span>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <span>© 2026 TariffScope · курсовая работа по РПИ</span>
        <ApiStatus />
        <span className="muted">
          Данные с сайтов операторов, Республика Татарстан. Цены могут отличаться — проверяйте на сайте оператора.
        </span>
      </div>
    </footer>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  // событие «просмотр страницы» для продуктовых метрик (таблица events)
  useEffect(() => track('page_view', undefined, { path: pathname }), [pathname]);
  return (
    <div className="app">
      <a href="#main" className="skip-link">
        Перейти к содержимому
      </a>
      <Header />
      <main id="main" className="container main">
        <Outlet />
      </main>
      <Footer />
      <CompareBar />
    </div>
  );
}
