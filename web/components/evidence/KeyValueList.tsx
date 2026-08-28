import type { ReactNode } from 'react';

export type KeyValueEntry = {
  readonly term: string;
  readonly value: ReactNode;
  /** Renders only in the developer projection. */
  readonly developerOnly?: boolean;
};

/**
 * The description list used across evidence surfaces. Hairline-separated rows,
 * mono values, no cards.
 */
export function KeyValueList({
  entries,
  columns = false,
}: {
  readonly entries: readonly KeyValueEntry[];
  readonly columns?: boolean;
}) {
  return (
    <dl className={columns ? 'kv-columns' : undefined}>
      {entries.map((entry) => (
        <div className={'kv' + (entry.developerOnly === true ? ' dev-only' : '')} key={entry.term}>
          <dt>{entry.term}</dt>
          <dd>{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}
