import { Link } from 'react-router-dom';
import { OperatorBadge } from '../components/OperatorBadge';
import { ErrorState, SkeletonGrid } from '../components/States';
import { useOperators } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatRub, plural } from '../utils/format';

export function OperatorsPage() {
  useDocumentTitle('Операторы');
  // GET /api/operators: число тарифов и минимальная цена считаются в БД (GROUP BY)
  const catalog = useOperators();

  return (
    <>
      <div className="page-head">
        <h1>Операторы Татарстана</h1>
        <p className="muted">Выберите оператора, чтобы посмотреть всю его линейку тарифов.</p>
      </div>
      {catalog.status === 'loading' && <SkeletonGrid count={6} />}
      {catalog.status === 'error' && <ErrorState error={catalog.error} onRetry={catalog.reload} />}
      {catalog.status === 'success' && (
        <div className="grid">
          {catalog.data.map((o) => {
            const min = o.minPriceMonthly ?? null;
            const count = o.tariffsCount ?? 0;
            return (
              <Link key={o.slug} to={`/operators/${o.slug}`} className="card op-card">
                <OperatorBadge operator={o} size="lg" />
                <p className="muted">{o.description}</p>
                <p className="op-card-meta">
                  {count > 0 ? (
                    <>
                      {count} {plural(count, 'тариф', 'тарифа', 'тарифов')}
                      {min != null && <> · от {formatRub(min)} в месяц</>}
                    </>
                  ) : (
                    'тарифы скоро появятся'
                  )}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
