import type { Filters, SortKey } from '../types';

/** Фильтры каталога в адресной строке. Сама фильтрация, сортировка и пагинация
 *  выполняются на сервере (GET /api/tariffs), здесь — только разбор и сборка параметров URL. */

export const PAGE_SIZE = 12;

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'price_asc', label: 'Сначала дешёвые' },
  { value: 'price_desc', label: 'Сначала дорогие' },
  { value: 'gb_price', label: 'Цена за 1 ГБ' },
  { value: 'gb_desc', label: 'Больше интернета' },
  { value: 'minutes_desc', label: 'Больше минут' },
];

export const DEFAULT_FILTERS: Filters = {
  q: '',
  operators: [],
  minPrice: null,
  maxPrice: null,
  minGb: null,
  unlimited: false,
  sort: 'price_asc',
  page: 1,
};

const numOrNull = (v: string | null): number | null => {
  if (v == null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Фильтры живут в адресной строке: ссылкой на подборку можно поделиться. */
export function filtersFromParams(p: URLSearchParams): Filters {
  const sort = p.get('sort') as SortKey | null;
  return {
    q: p.get('q') ?? '',
    operators: (p.get('operator') ?? '').split(',').filter(Boolean),
    minPrice: numOrNull(p.get('minPrice')),
    maxPrice: numOrNull(p.get('maxPrice')),
    minGb: numOrNull(p.get('minGb')),
    unlimited: p.get('unlimited') === '1',
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as SortKey) : 'price_asc',
    page: Math.max(1, numOrNull(p.get('page')) ?? 1),
  };
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.operators.length) p.set('operator', f.operators.join(','));
  if (f.minPrice != null) p.set('minPrice', String(f.minPrice));
  if (f.maxPrice != null) p.set('maxPrice', String(f.maxPrice));
  if (f.minGb != null) p.set('minGb', String(f.minGb));
  if (f.unlimited) p.set('unlimited', '1');
  if (f.sort !== 'price_asc') p.set('sort', f.sort);
  if (f.page > 1) p.set('page', String(f.page));
  return p;
}

export function countActiveFilters(f: Filters): number {
  return [
    f.q,
    f.operators.length,
    f.minPrice != null,
    f.maxPrice != null,
    f.minGb != null,
    f.unlimited,
  ].filter(Boolean).length;
}
