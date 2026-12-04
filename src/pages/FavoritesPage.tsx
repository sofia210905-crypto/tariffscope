import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, SkeletonGrid } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { useAuth, useFavorites } from '../context/AppState';
import { useFavoriteTariffs } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function FavoritesPage() {
  useDocumentTitle('Избранное');
  const { user } = useAuth();
  const favorites = useFavorites();
  // GET /api/favorites с токеном: список хранится в БД (таблица favorites) и одинаков на всех устройствах
  const result = useFavoriteTariffs(favorites.ids.join(','));

  return (
    <>
      <div className="page-head">
        <h1>Избранное</h1>
        {user && <p className="muted">Тарифы, которые вы сохранили, {user.name}.</p>}
      </div>
      {result.status === 'loading' && <SkeletonGrid count={3} />}
      {result.status === 'error' && <ErrorState error={result.error} onRetry={result.reload} />}
      {result.status === 'success' &&
        (() => {
          // пока сервер не ответил на удаление, скрываем тариф сразу
          const list = result.data.tariffs.filter((t) => favorites.has(t.id));
          return list.length === 0 ? (
            <EmptyState
              icon="♡"
              title="Здесь пока пусто"
              text="Нажмите на сердечко на карточке тарифа, чтобы сохранить его."
              action={
                <Link className="btn btn-primary" to="/tariffs">
                  Перейти в каталог
                </Link>
              }
            />
          ) : (
            <TariffGrid tariffs={list} operators={result.data.operators} />
          );
        })()}
    </>
  );
}
