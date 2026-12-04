import type { Filters } from '../types';
import {
  getFavorites,
  getMeta,
  getOperator,
  getOperators,
  getRecommendations,
  getTariff,
  getTariffs,
  getTariffsByIds,
} from '../utils/api';
import { PAGE_SIZE, filtersToParams } from '../utils/filters';
import type { WizardAnswers } from '../utils/wizard';
import { useAsync } from './useAsync';

/** Хуки данных для страниц. Каждый — запрос к REST API; возвращает status: loading | error | success и reload(). */

export const useOperators = () => useAsync(getOperators, []);

export const useOperator = (slug: string) => useAsync(() => getOperator(slug), [slug]);

export const useTariff = (id: string) => useAsync(() => getTariff(id), [id]);

/** Каталог: фильтры уходят на сервер, в ответ — одна страница результатов. */
export const useTariffSearch = (filters: Filters) =>
  useAsync(() => getTariffs({ ...filters, pageSize: PAGE_SIZE }), [filtersToParams(filters).toString()], {
    keepData: true,
  });

/** Главная: сведения о данных, операторы и три самых доступных тарифа — три запроса параллельно. */
export const useHome = () =>
  useAsync(
    () =>
      Promise.all([
        getMeta(),
        getOperators(),
        getTariffs({ minGb: 10, noConstructor: true, sort: 'price_asc', pageSize: 3 }),
      ]).then(([meta, operators, cheapest]) => ({ meta, operators, cheapest: cheapest.items })),
    [],
  );

export const useCompareData = (ids: string[]) =>
  useAsync(
    () => Promise.all([getTariffsByIds(ids), getOperators()]).then(([tariffs, operators]) => ({ tariffs, operators })),
    [ids.join(',')],
  );

export const useRecommendations = (answers: WizardAnswers) =>
  useAsync(
    () =>
      Promise.all([getRecommendations(answers), getOperators()]).then(([recs, operators]) => ({ recs, operators })),
    [answers.internet, answers.calls, answers.budget, answers.operator],
  );

export const useFavoriteTariffs = (key: string) =>
  useAsync(
    () => Promise.all([getFavorites(), getOperators()]).then(([tariffs, operators]) => ({ tariffs, operators })),
    [key],
    { keepData: true },
  );
