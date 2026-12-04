import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorState, SkeletonGrid } from '../components/States';
import { TariffGrid } from '../components/TariffGrid';
import { OperatorBadge } from '../components/OperatorBadge';
import { useHome } from '../hooks/useData';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatDate, plural } from '../utils/format';

const QUICK = [
  { label: 'Безлимитный интернет', to: '/tariffs?unlimited=1' },
  { label: 'До 500 ₽', to: '/tariffs?maxPrice=500' },
  { label: 'От 50 ГБ', to: '/tariffs?minGb=50' },
  { label: 'Больше минут', to: '/tariffs?sort=minutes_desc' },
  { label: 'Выгодный 1 ГБ', to: '/tariffs?sort=gb_price' },
];

export function HomePage() {
  useDocumentTitle('');
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  // три запроса к API параллельно: /api/meta, /api/operators, /api/tariffs?pageSize=3
  const home = useHome();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(q.trim() ? `/tariffs?q=${encodeURIComponent(q.trim())}` : '/tariffs');
  };

  return (
    <>
      <section className="hero">
        <div>
          <p className="eyebrow">Татарстан · 5 операторов · реальные цены</p>
          <h1>Найдите тариф, за который не придётся переплачивать</h1>
          <p className="lead">
            Сравниваем тарифы МТС, Билайна, МегаФона, Т2 и Yota по цене за месяц, гигабайтам и минутам —
            даже если у оператора цена указана за 30 дней или за год вперёд.
          </p>
          <form className="search" role="search" onSubmit={submit}>
            <input
              type="search"
              placeholder="Название тарифа, например «Black»"
              aria-label="Поиск тарифа"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              Найти
            </button>
          </form>
          <div className="chips">
            {QUICK.map((c) => (
              <Link key={c.to} to={c.to} className="chip">
                {c.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="hero-card">
          <p className="eyebrow">Не знаете, что выбрать?</p>
          <h2>Подбор за 3 вопроса</h2>
          <p className="muted">Расскажите, сколько звоните и сидите в интернете, — покажем три подходящих тарифа.</p>
          <Link to="/wizard" className="btn btn-primary btn-block">
            Подобрать тариф
          </Link>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Самые доступные тарифы</h2>
          <Link to="/tariffs" className="link">
            Весь каталог →
          </Link>
        </div>
        {home.status === 'loading' && <SkeletonGrid count={3} />}
        {home.status === 'error' && <ErrorState error={home.error} onRetry={home.reload} />}
        {home.status === 'success' && (
          <>
            <TariffGrid operators={home.data.operators} tariffs={home.data.cheapest} />
            <p className="muted small">
              {home.data.meta.updatedAt && <>Данные обновлены {formatDate(home.data.meta.updatedAt)} · </>}
              {home.data.meta.tariffsCount} {plural(home.data.meta.tariffsCount, 'тариф', 'тарифа', 'тарифов')} в базе ·{' '}
              {home.data.meta.region}
            </p>
          </>
        )}
      </section>

      {home.status === 'success' && (
        <section className="section">
          <div className="section-head">
            <h2>Операторы</h2>
          </div>
          <div className="op-strip">
            {home.data.operators.map((o) => (
              <Link key={o.slug} to={`/operators/${o.slug}`} className="op-tile">
                <OperatorBadge operator={o} size="lg" />
                <span className="muted small">{o.tariffsCount ?? 0} тарифов</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
