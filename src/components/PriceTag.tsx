import type { Tariff } from '../types';
import { formatRub, periodLabel } from '../utils/format';

/** Цена как у оператора + пересчёт в месяц, если период другой (30 дней, абонемент). */
export function PriceTag({ tariff, large = false }: { tariff: Tariff; large?: boolean }) {
  const showMonthly = tariff.period !== 'month' && Math.round(tariff.priceMonthly) !== Math.round(tariff.price);
  return (
    <div className={`price ${large ? 'price-lg' : ''}`}>
      <div className="price-main">
        {tariff.isConstructor && <span className="price-from">от </span>}
        <strong>{formatRub(tariff.price)}</strong>
        <span className="price-period"> {periodLabel(tariff.period)}</span>
        {tariff.priceOld != null && tariff.priceOld > tariff.price && (
          <s className="price-old">{formatRub(tariff.priceOld)}</s>
        )}
      </div>
      {showMonthly && <div className="price-monthly">≈ {formatRub(tariff.priceMonthly)} в месяц</div>}
    </div>
  );
}
