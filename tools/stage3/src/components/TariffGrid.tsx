import { useMemo } from 'react';
import { MAX_COMPARE, useCompare, useFavorites } from '../context/AppState';
import type { Operator, Tariff } from '../types';
import { CardProfiler } from './RenderStats';
import { TariffCard } from './TariffCard';

interface Props {
  tariffs: Tariff[];
  operators: Operator[];
  notes?: Record<string, string>;
}

/** Сетка карточек. Этап 3: контексты читает сетка, а карточка (React.memo) получает готовые флаги —
 *  при нажатии «Сравнить» перерисовывается только та карточка, у которой флаг изменился. */
export function TariffGrid({ tariffs, operators, notes }: Props) {
  const compare = useCompare();
  const favorites = useFavorites();
  const bySlug = useMemo(() => new Map(operators.map((o) => [o.slug, o])), [operators]);
  const compareFull = compare.ids.length >= MAX_COMPARE;
  return (
    <div className="grid">
      {tariffs.map((t) => (
        <CardProfiler key={t.id}>
          <TariffCard
            tariff={t}
            operator={bySlug.get(t.operator)}
            note={notes?.[t.id]}
            inCompare={compare.ids.includes(t.id)}
            isFav={favorites.ids.includes(t.id)}
            compareFull={compareFull}
            onToggleCompare={compare.toggle}
            onToggleFavorite={favorites.toggle}
          />
        </CardProfiler>
      ))}
    </div>
  );
}
