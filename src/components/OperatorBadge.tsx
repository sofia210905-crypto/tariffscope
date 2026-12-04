import { Link } from 'react-router-dom';
import type { Operator } from '../types';

interface Props {
  operator: Operator | undefined;
  link?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

/** Значок оператора: цветной кружок с буквой + название. Логотипы — позже, SVG (этап оптимизации). */
export function OperatorBadge({ operator, link = false, size = 'sm' }: Props) {
  if (!operator) return null;
  const content = (
    <>
      <span className={`op-dot op-dot-${size}`} style={{ background: operator.color }} aria-hidden="true">
        {operator.name.slice(0, 1)}
      </span>
      <span className="op-name">{operator.name}</span>
    </>
  );
  return link ? (
    <Link to={`/operators/${operator.slug}`} className="op-badge">
      {content}
    </Link>
  ) : (
    <span className="op-badge">{content}</span>
  );
}
