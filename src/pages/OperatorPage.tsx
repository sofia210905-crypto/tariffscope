import { Link, useParams } from 'react-router-dom';
import { OperatorBadge } from '../components/OperatorBadge';
import { EmptyState, ErrorState, NotFoundState, SkeletonGrid } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { useOperator } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function OperatorPage() {
  const { slug = '' } = useParams();
  // GET /api/operators/:slug — тарифы уже отсортированы по цене на сервере
  const result = useOperator(slug);
  const data = result.status === 'success' ? result.data : null;
  useDocumentTitle(data ? `Тарифы ${data.operator.name}` : 'Оператор');

  if (result.status === 'loading') return <SkeletonGrid count={6} />;
  if (result.status === 'error') return <ErrorState error={result.error} onRetry={result.reload} />;
  if (!data) return <NotFoundState title="Оператор не найден" text="Такого оператора нет в нашем каталоге." />;

  const { operator, tariffs } = data;

  return (
    <>
      <nav className="breadcrumbs" aria-label="Навигация">
        <Link to="/operators">Операторы</Link> / <span>{operator.name}</span>
      </nav>
      <div className="page-head op-head" style={{ borderColor: operator.color }}>
        <OperatorBadge operator={operator} size="lg" />
        <p className="muted">{operator.description}</p>
        <a href={operator.website} target="_blank" rel="noreferrer" className="link">
          Сайт оператора ↗
        </a>
      </div>

      {tariffs.length === 0 ? (
        <EmptyState
          title="Тарифов пока нет"
          text={`Мы ещё не собрали тарифы ${operator.name}. Посмотрите предложения других операторов.`}
          action={
            <Link className="btn btn-primary" to="/tariffs">
              Перейти в каталог
            </Link>
          }
        />
      ) : (
        <section className="section">
          <TariffGrid tariffs={tariffs} operators={[operator]} />
        </section>
      )}
    </>
  );
}
