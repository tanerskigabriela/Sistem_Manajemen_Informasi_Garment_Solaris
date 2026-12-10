import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

export interface CardProps {
  title?: string;
  count?: number;
  linkLabel?: string;
  linkTo?: string;
  headerAction?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
  className?: string;
}

export function Card({
  title,
  count,
  linkLabel,
  linkTo,
  headerAction,
  children,
  bodyClassName = '',
  className = '',
}: CardProps) {
  const hasHeader = Boolean(title || headerAction || (linkLabel && linkTo));

  return (
    <section className={`border border-line bg-surface ${className}`}>
      {hasHeader && (
        <div className="flex items-center justify-between gap-3 border-b border-line bg-strip px-4 py-2.5">
          <div className="flex items-center gap-2">
            {title && (
              <h2 className="text-[13.5px] font-bold text-ink">{title}</h2>
            )}
            {typeof count === 'number' && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-note-bg px-1.5 text-[11px] font-bold text-note-ink">
                {count}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {headerAction}
            {linkLabel && linkTo && (
              <Link
                to={linkTo}
                className="text-[12.5px] font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
              >
                {linkLabel}
              </Link>
            )}
          </div>
        </div>
      )}

      <div className={bodyClassName}>{children}</div>
    </section>
  );
}