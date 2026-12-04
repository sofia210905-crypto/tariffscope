import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Три обязательных состояния данных: загрузка (скелетоны), ошибка, пустой результат. */

export function SkeletonCard() {
  return (
    <div className="card skeleton-card" aria-hidden="true">
      <div className="sk sk-line sk-short" />
      <div className="sk sk-line sk-title" />
      <div className="sk-row">
        <div className="sk sk-box" />
        <div className="sk sk-box" />
        <div className="sk sk-box" />
      </div>
      <div className="sk sk-line sk-price" />
      <div className="sk sk-btn" />
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid" role="status" aria-label="Загрузка тарифов">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}

export function SkeletonBlock({ lines = 4 }: { lines?: number }) {
  return (
    <div className="panel" role="status" aria-label="Загрузка">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="sk sk-line" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

interface ErrorStateProps {
  error?: Error | null;
  onRetry?: () => void;
  title?: string;
}

export function ErrorState({ error, onRetry, title = 'Не удалось загрузить данные' }: ErrorStateProps) {
  return (
    <div className="state state-error" role="alert">
      <div className="state-icon" aria-hidden="true">!</div>
      <h2>{title}</h2>
      <p className="muted">{error?.message ?? 'Проверьте подключение к интернету и попробуйте ещё раз.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          Повторить
        </button>
      )}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  text?: string;
  action?: ReactNode;
  icon?: string;
}

export function EmptyState({ title, text, action, icon = '∅' }: EmptyStateProps) {
  return (
    <div className="state state-empty">
      <div className="state-icon" aria-hidden="true">
        {icon}
      </div>
      <h2>{title}</h2>
      {text && <p className="muted">{text}</p>}
      {action}
    </div>
  );
}

export function NotFoundState({ title, text }: { title: string; text: string }) {
  return (
    <EmptyState
      icon="?"
      title={title}
      text={text}
      action={
        <div className="row-gap">
          <Link className="btn btn-primary" to="/tariffs">
            В каталог
          </Link>
          <Link className="btn" to="/">
            На главную
          </Link>
        </div>
      }
    />
  );
}
