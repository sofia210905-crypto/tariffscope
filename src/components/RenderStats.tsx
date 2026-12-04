import { Profiler, useEffect, useState, type ProfilerOnRenderCallback, type ReactNode } from 'react';
import { readJson, writeJson } from '../utils/storage';

/** Счётчик перерисовок для таблицы метрик (колонки «Коммиты» и «Рендеры TariffCard»).
 *  Работает только в режиме разработки (npm run dev): в сборке React не вызывает onRender.
 *  Включить панель: открыть любую страницу с ?debug=1; выключить: ?debug=0. */

const stats = { commits: 0, cards: 0 };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

const onAppRender: ProfilerOnRenderCallback = (_id, phase) => {
  if (phase !== 'nested-update') stats.commits += 1;
  notify();
};

const onCardRender: ProfilerOnRenderCallback = () => {
  stats.cards += 1;
  notify();
};

/** Оборачивает всё приложение: считает коммиты (сколько раз React обновил экран). */
export function AppProfiler({ children }: { children: ReactNode }) {
  return (
    <Profiler id="app" onRender={onAppRender}>
      {children}
    </Profiler>
  );
}

/** Оборачивает одну карточку тарифа: считает, сколько раз карточки перерисовывались. */
export function CardProfiler({ children }: { children: ReactNode }) {
  return (
    <Profiler id="TariffCard" onRender={onCardRender}>
      {children}
    </Profiler>
  );
}

function debugEnabled(): boolean {
  const flag = new URLSearchParams(window.location.search).get('debug');
  if (flag === '1') writeJson('ts.debug', true);
  if (flag === '0') writeJson('ts.debug', false);
  return readJson<boolean>('ts.debug', false);
}

/** Панель в углу экрана с текущими счётчиками и кнопкой «Сбросить». */
export function RenderStatsPanel() {
  const [enabled] = useState(debugEnabled);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    // обновляем панель не на каждый рендер, а раз в 300 мс — иначе она сама добавляла бы коммиты
    let dirty = false;
    const mark = () => {
      dirty = true;
    };
    listeners.add(mark);
    const timer = setInterval(() => {
      if (dirty) {
        dirty = false;
        setTick((n) => n + 1);
      }
    }, 300);
    return () => {
      listeners.delete(mark);
      clearInterval(timer);
    };
  }, [enabled]);

  if (!enabled || !import.meta.env.DEV) return null;
  return (
    <div className="render-stats" aria-hidden="true">
      <strong>Замер ре-рендеров</strong>
      <span>Коммиты: {stats.commits}</span>
      <span>Рендеры TariffCard: {stats.cards}</span>
      <button
        type="button"
        onClick={() => {
          stats.commits = 0;
          stats.cards = 0;
          setTick((n) => n + 1);
        }}
      >
        Сбросить
      </button>
    </div>
  );
}
