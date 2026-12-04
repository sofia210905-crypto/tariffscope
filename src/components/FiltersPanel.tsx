import { useEffect, useState } from 'react';
import type { Filters, Operator } from '../types';
import { countActiveFilters } from '../utils/filters';

interface Props {
  filters: Filters;
  operators: Operator[];
  onChange: (patch: Partial<Filters>) => void;
  onReset: () => void;
}

const GB_PRESETS = [5, 10, 20, 30, 50];

/** Поле с числом: значение уходит в фильтр, когда пользователь закончил ввод (blur / Enter). */
function NumberField({
  label,
  value,
  onCommit,
  placeholder,
}: {
  label: string;
  value: number | null;
  onCommit: (v: number | null) => void;
  placeholder: string;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  useEffect(() => setText(value == null ? '' : String(value)), [value]);
  const commit = () => {
    const n = text.trim() === '' ? null : Number(text);
    onCommit(n != null && Number.isFinite(n) && n >= 0 ? n : null);
  };
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        step={50}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
    </label>
  );
}

export function FiltersPanel({ filters, operators, onChange, onReset }: Props) {
  const active = countActiveFilters(filters);

  const toggleOperator = (slug: string) => {
    const next = filters.operators.includes(slug)
      ? filters.operators.filter((s) => s !== slug)
      : [...filters.operators, slug];
    onChange({ operators: next });
  };

  return (
    <aside className="panel filters" aria-label="Фильтры">
      <div className="filters-head">
        <h2>Фильтры</h2>
        {active > 0 && (
          <button type="button" className="link-btn" onClick={onReset}>
            Сбросить ({active})
          </button>
        )}
      </div>

      <fieldset>
        <legend>Оператор</legend>
        {operators.map((o) => (
          <label key={o.slug} className="check">
            <input
              type="checkbox"
              checked={filters.operators.includes(o.slug)}
              onChange={() => toggleOperator(o.slug)}
            />
            <span className="op-dot op-dot-xs" style={{ background: o.color }} aria-hidden="true" />
            {o.name}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Цена в месяц, ₽</legend>
        <div className="row-2">
          <NumberField label="от" placeholder="0" value={filters.minPrice} onCommit={(v) => onChange({ minPrice: v })} />
          <NumberField
            label="до"
            placeholder="5000"
            value={filters.maxPrice}
            onCommit={(v) => onChange({ maxPrice: v })}
          />
        </div>
      </fieldset>

      <fieldset>
        <legend>Интернет, не меньше</legend>
        <div className="chips">
          {GB_PRESETS.map((gb) => (
            <button
              key={gb}
              type="button"
              className={`chip ${filters.minGb === gb ? 'is-active' : ''}`}
              aria-pressed={filters.minGb === gb}
              onClick={() => onChange({ minGb: filters.minGb === gb ? null : gb })}
            >
              {gb} ГБ
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={filters.unlimited}
            onChange={(e) => onChange({ unlimited: e.target.checked })}
          />
          Только безлимитный интернет
        </label>
      </fieldset>
    </aside>
  );
}
