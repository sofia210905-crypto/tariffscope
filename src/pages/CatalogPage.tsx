import { useEffect, useState } from 'react';
import { FiltersPanel } from '../components/FiltersPanel';
import { Pagination } from '../components/Pagination';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { useOperators, useTariffSearch } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useFilters } from '../hooks/useFilters';
import { SORT_OPTIONS } from '../utils/filters';
import { plural } from '../utils/format';
import { track } from '../utils/track';
import type { SortKey } from '../types';

export function CatalogPage() {
  useDocumentTitle('Каталог тарифов');
  const operators = useOperators();
  const { filters, update, reset } = useFilters();
  // фильтрация, сортировка и пагинация — на сервере: GET /api/tariffs?operator=…&minGb=…&page=…
  const result = useTariffSearch(filters);
  const [q, setQ] = useState(filters.q);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => setQ(filters.q), [filters.q]);

  // поиск по названию применяется через 300 мс после последнего нажатия
  useEffect(() => {
    if (q === filters.q) return;
    const timer = setTimeout(() => {
      update({ q });
      if (q.trim()) track('search', undefined, { q: q.trim() });
    }, 300);
    return () => clearTimeout(timer);
  }, [q, filters.q, update]);

  const opList = operators.status === 'success' ? operators.data : [];

  return (
    <>
      <div className="page-head">
        <h1>Каталог тарифов</h1>
        <p className="muted">Цены приведены к месяцу, чтобы тарифы с разным периодом оплаты можно было сравнить.</p>
      </div>

      <div className="catalog">
        <div className={`catalog-filters ${showFilters ? 'is-open' : ''}`}>
          {operators.status === 'success' && (
            <FiltersPanel
              filters={filters}
              operators={opList.filter((o) => (o.tariffsCount ?? 0) > 0)}
              onChange={update}
              onReset={reset}
            />
          )}
        </div>

        <div className="catalog-main">
          <div className="toolbar">
            <input
              type="search"
              className="toolbar-search"
              placeholder="Поиск по названию"
              aria-label="Поиск по названию тарифа"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="sort">
              <span className="sr-only">Сортировка</span>
              <select value={filters.sort} onChange={(e) => update({ sort: e.target.value as SortKey })}>
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-sm filters-toggle" onClick={() => setShowFilters((v) => !v)}>
              Фильтры
            </button>
          </div>

          {result.status === 'loading' && <SkeletonGrid count={6} />}
          {result.status === 'error' && <ErrorState error={result.error} onRetry={result.reload} />}
          {result.status === 'success' && result.data.total === 0 && (
            <EmptyState
              title="Ничего не нашлось"
              text="Под эти условия нет ни одного тарифа. Попробуйте ослабить фильтры."
              action={
                <button type="button" className="btn btn-primary" onClick={reset}>
                  Сбросить фильтры
                </button>
              }
            />
          )}
          {result.status === 'success' && result.data.total > 0 && (
            <div className={result.refreshing ? 'is-refreshing' : undefined} aria-busy={result.refreshing}>
              <p className="muted small" aria-live="polite">
                Найдено {result.data.total} {plural(result.data.total, 'тариф', 'тарифа', 'тарифов')}
              </p>
              <TariffGrid tariffs={result.data.items} operators={opList} />
              <Pagination
                page={result.data.page}
                pages={result.data.pages}
                onChange={(page) => {
                  update({ page });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
