import { memo } from 'react';
import { Link } from 'react-router-dom';
import type { Operator, Tariff } from '../types';
import { formatInternet, formatMinutes, formatSms } from '../utils/format';
import { track } from '../utils/track';
import { OperatorBadge } from './OperatorBadge';
import { PriceTag } from './PriceTag';
import { CardProfiler } from './RenderStats';

interface Props {
  tariff: Tariff;
  operator: Operator | undefined;
  note?: string;
  inCompare: boolean;
  isFav: boolean;
  compareFull: boolean;
  onToggleCompare: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

/** Карточка тарифа. React.memo: перерисовывается, только если изменились её собственные props. */
export const TariffCard = memo(function TariffCard({
  tariff,
  operator,
  note,
  inCompare,
  isFav,
  compareFull,
  onToggleCompare,
  onToggleFavorite,
}: Props) {

  // счётчик ре-рендеров стоит внутри memo-компонента: считает только настоящие перерисовки карточки
  return (
    <CardProfiler>
    <article className="card tariff-card">
      <div className="card-top">
        <OperatorBadge operator={operator} />
        <button
          type="button"
          className={`icon-btn ${isFav ? 'is-active' : ''}`}
          aria-pressed={isFav}
          aria-label={isFav ? 'Убрать из избранного' : 'Добавить в избранное'}
          title={isFav ? 'Убрать из избранного' : 'В избранное'}
          onClick={() => onToggleFavorite(tariff.id)}
        >
          {isFav ? '♥' : '♡'}
        </button>
      </div>

      <h3 className="card-title">
        <Link to={`/tariffs/${tariff.id}`}>{tariff.name}</Link>
      </h3>
      <div className="tags">
        {tariff.isConstructor && <span className="tag">конструктор</span>}
        {tariff.discounts.length > 0 && <span className="tag tag-accent">есть скидка</span>}
      </div>

      <dl className="quota">
        <div>
          <dt>Интернет</dt>
          <dd>{formatInternet(tariff)}</dd>
        </div>
        <div>
          <dt>Минуты</dt>
          <dd>{formatMinutes(tariff, true)}</dd>
        </div>
        <div>
          <dt>SMS</dt>
          <dd>{formatSms(tariff, true)}</dd>
        </div>
      </dl>

      {note && <p className="card-note">{note}</p>}

      <div className="card-bottom">
        <PriceTag tariff={tariff} />
        <div className="card-actions">
          <Link className="btn btn-sm" to={`/tariffs/${tariff.id}`}>
            Подробнее
          </Link>
          <button
            type="button"
            className={`btn btn-sm ${inCompare ? 'btn-primary' : 'btn-outline'}`}
            aria-pressed={inCompare}
            disabled={!inCompare && compareFull}
            title={!inCompare && compareFull ? 'В сравнении уже 4 тарифа' : undefined}
            onClick={() => {
              if (!inCompare) track('compare_add', tariff.id);
              onToggleCompare(tariff.id);
            }}
          >
            {inCompare ? '✓ В сравнении' : 'Сравнить'}
          </button>
        </div>
      </div>
    </article>
    </CardProfiler>
  );
});
