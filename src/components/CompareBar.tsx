import { Link, useLocation } from 'react-router-dom';
import { MAX_COMPARE, useCompare } from '../context/AppState';

/** Плашка внизу экрана: сколько тарифов в сравнении и кнопка перейти к таблице. */
export function CompareBar() {
  const { ids, clear } = useCompare();
  const { pathname } = useLocation();
  if (ids.length === 0 || pathname.startsWith('/compare')) return null;
  return (
    <div className="compare-bar" role="region" aria-label="Сравнение">
      <span>
        В сравнении: <strong>{ids.length}</strong> из {MAX_COMPARE}
      </span>
      <div className="row-gap">
        <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>
          Очистить
        </button>
        <Link className="btn btn-sm btn-primary" to={`/compare?ids=${ids.join(',')}`}>
          Сравнить
        </Link>
      </div>
    </div>
  );
}
