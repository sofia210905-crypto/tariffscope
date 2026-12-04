import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { OperatorBadge } from '../components/OperatorBadge';
import { PriceTag } from '../components/PriceTag';
import { ErrorState, NotFoundState, SkeletonBlock } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { useCompare, useFavorites } from '../context/AppState';
import { useOperators, useTariff } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  formatDate,
  formatInternet,
  formatMinutes,
  formatRub,
  formatSms,
  periodLabel,
  pricePerGb,
} from '../utils/format';
import { track } from '../utils/track';

export function TariffPage() {
  const { id = '' } = useParams();
  // GET /api/tariffs/:id — тариф, оператор, история цены и похожие тарифы одним ответом
  const result = useTariff(id);
  const operators = useOperators(); // для значков операторов у «похожих» тарифов
  const compare = useCompare();
  const favorites = useFavorites();

  const detail = result.status === 'success' ? result.data : null;
  useDocumentTitle(detail ? detail.tariff.name : 'Тариф');

  useEffect(() => {
    if (detail) track('view_tariff', detail.tariff.id);
  }, [detail]);

  if (result.status === 'loading') return <SkeletonBlock lines={6} />;
  if (result.status === 'error') return <ErrorState error={result.error} onRetry={result.reload} />;
  if (!detail) {
    return (
      <NotFoundState
        title="Тариф не найден"
        text="Возможно, оператор убрал его из продажи или ссылка набрана с ошибкой."
      />
    );
  }

  const { tariff, operator, priceHistory, similar } = detail;
  const perGb = pricePerGb(tariff);
  const inCompare = compare.has(tariff.id);
  const isFav = favorites.has(tariff.id);

  const rows: [string, string][] = [
    ['Интернет', formatInternet(tariff)],
    ['Минуты', formatMinutes(tariff)],
    ['SMS', formatSms(tariff)],
    ['Цена у оператора', `${formatRub(tariff.price)} ${periodLabel(tariff.period)}`],
    ['Цена в пересчёте на месяц', formatRub(tariff.priceMonthly)],
    ['Цена за 1 ГБ', perGb != null ? `${formatRub(perGb)}` : '—'],
  ];

  return (
    <>
      <nav className="breadcrumbs" aria-label="Навигация">
        <Link to="/tariffs">Каталог</Link> / <Link to={`/operators/${operator.slug}`}>{operator.name}</Link> /{' '}
        <span>{tariff.name}</span>
      </nav>

      <div className="detail">
        <div className="panel detail-main">
          <OperatorBadge operator={operator} link size="md" />
          <h1>{tariff.name}</h1>
          {tariff.isConstructor && (
            <p className="notice">
              Это конструктор: цена указана минимальная, итог зависит от выбранных гигабайт и минут.
            </p>
          )}
          <table className="spec">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {tariff.discounts.length > 0 && (
            <section className="discounts">
              <h2>Скидки и абонементы</h2>
              <ul>
                {tariff.discounts.map((d, i) => (
                  <li key={i}>
                    <strong>{formatRub(d.price)}</strong> — {d.condition}
                    {d.details && <div className="muted small">{d.details}</div>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="history">
            <h2>История цены</h2>
            {priceHistory.length > 0 && (
              <table className="spec">
                <tbody>
                  {priceHistory.map((p) => (
                    <tr key={p.date}>
                      <th scope="row">{formatDate(p.date)}</th>
                      <td>
                        {formatRub(p.price)} {periodLabel(tariff.period)}
                        {p.priceMonthly !== p.price && <span className="muted"> · {formatRub(p.priceMonthly)} в месяц</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted small">
              {priceHistory.length > 1
                ? 'Новая строка появляется, когда сборщик замечает изменение цены.'
                : `Цена зафиксирована ${formatDate(tariff.collectedAt)}. Изменения появятся здесь, когда сборщик заметит новую цену.`}
            </p>
          </section>
        </div>

        <aside className="panel detail-side">
          <PriceTag tariff={tariff} large />
          <button
            type="button"
            className={`btn btn-block ${inCompare ? 'btn-primary' : 'btn-outline'}`}
            aria-pressed={inCompare}
            disabled={!inCompare && compare.isFull}
            onClick={() => {
              if (!inCompare) track('compare_add', tariff.id);
              compare.toggle(tariff.id);
            }}
          >
            {inCompare ? '✓ В сравнении' : 'Добавить в сравнение'}
          </button>
          <button
            type="button"
            className="btn btn-block"
            aria-pressed={isFav}
            onClick={() => favorites.toggle(tariff.id)}
          >
            {isFav ? '♥ В избранном' : '♡ В избранное'}
          </button>
          {tariff.url && (
            <a
              className="btn btn-block btn-ghost"
              href={tariff.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => track('go_to_operator', tariff.id)}
            >
              На сайт оператора ↗
            </a>
          )}
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Похожие по цене</h2>
          </div>
          <TariffGrid tariffs={similar} operators={operators.status === 'success' ? operators.data : [operator]} />
        </section>
      )}
    </>
  );
}
