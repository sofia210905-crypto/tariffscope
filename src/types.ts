/** Единая модель данных. Совпадает со схемами ответов REST API (backend/app/schemas.py)
 *  и с таблицами БД (tariffs, tariff_discounts, tariff_price_history). */

/** Период цены: "month" — календарный месяц, "30d"/"90d"… — N дней, "day" — сутки. */
export type Period = string;

/** Сейчас в каталоге только мобильная связь; тарифы для модемов и устройств убраны (решение 22.11.2026). */
export type Category = 'mobile' | 'devices';

export interface Discount {
  price: number;
  condition: string;
  details: string;
}

export interface Tariff {
  id: string;
  externalId: string;
  operator: string;
  name: string;
  price: number;
  period: Period;
  /** Цена, приведённая к календарному месяцу: P × 30,42 / d. По ней сравниваем. */
  priceMonthly: number;
  priceOld: number | null;
  internetGb: number | null;
  internetUnlimited: boolean;
  minutes: number | null;
  minutesUnlimited: boolean;
  sms: number | null;
  smsUnlimited?: boolean;
  isConstructor: boolean;
  category: Category;
  url: string;
  collectedAt: string;
  discounts: Discount[];
}

export interface Operator {
  slug: string;
  name: string;
  color: string;
  website: string;
  description: string;
  /** Считаются в БД (GET /api/operators). */
  tariffsCount?: number;
  minPriceMonthly?: number | null;
}

/** Ответ GET /api/tariffs: страница каталога, отфильтрованная и отсортированная на сервере. */
export interface TariffPageResult {
  items: Tariff[];
  total: number;
  page: number;
  pages: number;
  pageSize: number;
}

export interface PricePoint {
  date: string;
  price: number;
  priceMonthly: number;
}

/** Ответ GET /api/tariffs/:id */
export interface TariffDetail {
  tariff: Tariff;
  operator: Operator;
  priceHistory: PricePoint[];
  similar: Tariff[];
}

/** Ответ GET /api/operators/:slug */
export interface OperatorDetail {
  operator: Operator;
  tariffs: Tariff[];
}

/** Ответ GET /api/meta */
export interface Meta {
  updatedAt: string | null;
  region: string;
  tariffsCount: number;
  operatorsCount: number;
}

/** Ответ POST /api/recommendations */
export interface Recommendation {
  tariff: Tariff;
  score: number;
  reasons: string[];
}

export type SortKey = 'price_asc' | 'price_desc' | 'gb_price' | 'gb_desc' | 'minutes_desc';

export interface Filters {
  q: string;
  operators: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minGb: number | null;
  unlimited: boolean;
  sort: SortKey;
  page: number;
}

export interface User {
  id?: number;
  name: string;
  email: string;
}

/** Ответ POST /api/auth/login и /api/auth/register */
export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  user: User;
}
