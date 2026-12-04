import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Filters } from '../types';
import { DEFAULT_FILTERS, filtersFromParams, filtersToParams } from '../utils/filters';

/** Фильтры каталога, синхронизированные с адресной строкой (?operator=mts&minGb=20…). */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);

  const update = useCallback(
    (patch: Partial<Filters>) => {
      // любое изменение фильтра, кроме смены страницы, возвращает на первую страницу
      const next: Filters = { ...filters, ...patch, page: patch.page ?? 1 };
      setParams(filtersToParams(next), { replace: true });
    },
    [filters, setParams],
  );

  const reset = useCallback(() => setParams(filtersToParams(DEFAULT_FILTERS)), [setParams]);

  return { filters, update, reset };
}
