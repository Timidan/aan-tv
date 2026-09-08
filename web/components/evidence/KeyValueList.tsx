import type { ReactNode } from 'react';

export type KeyValueEntry = {
  readonly term: string;
  readonly value: ReactNode;
  /** ponytail: an entry marked for developers is not drawn; the raw record is on /developers. */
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
      {entries.filter((entry) => entry.developerOnly !== true).map((entry) => (
        <div className="kv" key={entry.term}>
          <dt>{entry.term}</dt>
          <dd>{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}
