import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OperatorBadge } from '../components/OperatorBadge';
import { PriceTag } from '../components/PriceTag';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/States';
import { MAX_COMPARE, useCompare } from '../context/AppState';
import { useCompareData } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Tariff } from '../types';
import { track } from '../utils/track';
import { formatInternet, formatMinutes, formatRub, formatSms, pricePerGb } from '../utils/format';

interface Row {
  label: string;
  render: (t: Tariff) => string;
  /** Чем больше — тем лучше (для подсветки). null — строку не подсвечиваем. */
  score: ((t: Tariff) => number) | null;
}

const ROWS: Row[] = [
  { label: 'Цена в месяц', render: (t) => formatRub(t.priceMonthly), score: (t) => -t.priceMonthly },
  { label: 'Интернет', render: formatInternet, score: (t) => (t.internetUnlimited ? 1e9 : t.internetGb ?? 0) },
  { label: 'Минуты', render: formatMinutes, score: (t) => (t.minutesUnlimited ? 1e9 : t.minutes ?? 0) },
  { label: 'SMS', render: (t) => formatSms(t), score: (t) => (t.smsUnlimited ? 1e9 : t.sms ?? 0) },
  {
    label: 'Цена за 1 ГБ',
    render: (t) => {
      const v = pricePerGb(t);
      return v != null ? formatRub(v) : t.internetUnlimited ? 'безлимит' : '—';
    },
    score: (t) => {
      const v = pricePerGb(t);
      return v != null ? -v : -1e9;
    },
  },
  { label: 'Скидки и абонементы', render: (t) => (t.discounts.length ? `${t.discounts.length}` : '—'), score: null },
  { label: 'Конструктор', render: (t) => (t.isConstructor ? 'да' : 'нет'), score: null },
];

export function ComparePage() {
  useDocumentTitle('Сравнение тарифов');
  const [params, setParams] = useSearchParams();
  const compare = useCompare();

  // ссылкой ?ids=… можно поделиться; без неё берём тарифы, отмеченные на этом устройстве
  const urlIds = (params.get('ids') ?? '').split(',').filter(Boolean).slice(0, MAX_COMPARE);
  const ids = urlIds.length ? urlIds : compare.ids;
  // GET /api/compare?ids=… — тарифы в том порядке, в каком их добавили
  const catalog = useCompareData(ids);

  useEffect(() => {
    if (ids.length) track('compare_open', undefined, { count: ids.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')]);

  // держим адрес в актуальном виде, чтобы его можно было скопировать
  useEffect(() => {
    if (!urlIds.length && compare.ids.length) setParams({ ids: compare.ids.join(',') }, { replace: true });
  }, [urlIds.length, compare.ids, setParams]);

  const removeFromCompare = (id: string) => {
    compare.remove(id);
    const next = ids.filter((x) => x !== id);
    setParams(next.length ? { ids: next.join(',') } : {}, { replace: true });
  };

  if (catalog.status === 'loading') return <SkeletonBlock lines={6} />;
  if (catalog.status === 'error') return <ErrorState error={catalog.error} onRetry={catalog.reload} />;

  const tariffs = catalog.data.tariffs;

  if (tariffs.length === 0) {
    return (
      <EmptyState
        icon="⇄"
        title="Добавьте тарифы в сравнение"
        text="Нажмите «Сравнить» на карточках 2–4 тарифов, и здесь появится таблица с их отличиями."
        action={
          <Link className="btn btn-primary" to="/tariffs">
            Перейти в каталог
          </Link>
        }
      />
    );
  }

  const best = (row: Row): Set<string> => {
    if (!row.score || tariffs.length < 2) return new Set();
    const scores = tariffs.map((t) => row.score!(t));
    const max = Math.max(...scores);
    if (scores.every((s) => s === max)) return new Set();
    return new Set(tariffs.filter((_, i) => scores[i] === max).map((t) => t.id));
  };

  const opBySlug = new Map(catalog.data.operators.map((o) => [o.slug, o]));

  return (
    <>
      <div className="page-head">
        <h1>Сравнение тарифов</h1>
        <p className="muted">
          Лучшее значение в каждой строке подсвечено.{' '}
          {tariffs.length < 2 && 'Добавьте ещё хотя бы один тариф, чтобы увидеть разницу.'}
        </p>
      </div>

      <div className="table-wrap">
        <table className="compare">
          <thead>
            <tr>
              <th scope="col" className="sr-only-cell">
                Параметр
              </th>
              {tariffs.map((t) => (
                <th key={t.id} scope="col">
                  <OperatorBadge operator={opBySlug.get(t.operator)} />
                  <Link to={`/tariffs/${t.id}`} className="compare-name">
                    {t.name}
                  </Link>
                  <PriceTag tariff={t} />
                  <button type="button" className="link-btn" onClick={() => removeFromCompare(t.id)}>
                    Убрать
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => {
              const winners = best(row);
              return (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {tariffs.map((t) => (
                    <td key={t.id} className={winners.has(t.id) ? 'is-best' : ''}>
                      {row.render(t)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="row-gap" style={{ marginTop: '1rem' }}>
        {tariffs.length < MAX_COMPARE && (
          <Link className="btn" to="/tariffs">
            + Добавить тариф
          </Link>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(window.location.href);
          }}
        >
          Скопировать ссылку
        </button>
      </div>
    </>
  );
}
