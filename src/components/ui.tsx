import Link from 'next/link';
import type { ReactNode } from 'react';

export type Search = Record<string, string | string[] | undefined>;
export const field = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : '';

export function Header({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}

export function Section({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Notice({ query }: { query: Search }) {
  const error = field(query.error);
  const notice = field(query.notice);
  if (!error && !notice) {
    return null;
  }

  return (
    <div
      className={error ? 'notice notice-error' : 'notice'}
      role={error ? 'alert' : 'status'}
    >
      {error || notice}
    </div>
  );
}

export function Status({
  children,
  tone = 'muted',
}: {
  children: ReactNode;
  tone?: 'muted' | 'good' | 'warn' | 'bad';
}) {
  return (
    <span className={`status status-${tone}`}>
      <span aria-hidden />
      {children}
    </span>
  );
}

const dateOptions = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: process.env.APP_TIME_ZONE ?? 'Europe/Tallinn',
});
export const formatDate = (date: Date | null | undefined) =>
  date ? dateOptions.format(date) : '—';
const numberFormat = new Intl.NumberFormat('en');
export const formatNumber = (value: number) => numberFormat.format(value);

export function Pagination({
  path,
  page,
  total,
  size,
  query = {},
}: {
  path: string;
  page: number;
  total: number;
  size: number;
  query?: Record<string, string>;
}) {
  if (total <= size && page === 1) {
    return null;
  }

  const link = (target: number) =>
    `${path}?${new URLSearchParams({ ...query, page: String(target) }).toString()}`;

  return (
    <nav className="pagination" aria-label="Pagination">
      <span>
        Page {page} of {Math.max(1, Math.ceil(total / size))}
      </span>
      <div className="button-row">
        {page > 1 && (
          <Link className="btn btn-secondary btn-small" href={link(page - 1)}>
            Previous
          </Link>
        )}
        {page * size < total && (
          <Link className="btn btn-secondary btn-small" href={link(page + 1)}>
            Next
          </Link>
        )}
      </div>
    </nav>
  );
}

export function pageNumber(value: string) {
  const parsed = Number(value);

  return Number.isSafeInteger(parsed)
    ? Math.min(100000, Math.max(1, parsed))
    : 1;
}
