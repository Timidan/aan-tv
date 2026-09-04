import { formatCount } from '@/lib/format/measure.ts';

/**
 * A row of counted values, drawn at length against a denominator the caller
 * states out loud.
 *
 * This is the only shape primitive on Home, and it is deliberately the dullest
 * one that can carry a count. Everything it draws is a bar whose length is one
 * counted value over one stated whole, on a labelled row, with the figure
 * printed beside it. There is no axis to misread, no curve fitted through
 * anything, and no second series sharing a scale it was never measured on.
 *
 * The rules that keep a bar honest:
 *
 *   - **The denominator is stated, never inferred.** A caller passes the whole
 *     it measured against and writes a sentence naming it. A chart with no
 *     honest whole passes `null` and the figures render with no bar at all,
 *     because a bar against an assumed total is a claim nobody made.
 *   - **Order is the caller's, and the caller's is the Publication's.** Nothing
 *     here sorts. A chart that arranged itself by bar length would publish an
 *     order the evidence never had, and would invite a reading of the first row
 *     that the Method never supports.
 *   - **The bar is decoration; the row is the fact.** The label and the count
 *     are text, so the whole shape is readable with no colour and no geometry.
 *     The bar itself is hidden from assistive technology rather than described
 *     twice.
 *   - **A row with no measurement keeps its name.** It renders its stated
 *     reason instead of a zero-length bar, because an empty bar and a bar of
 *     length zero look identical and mean different things.
 */

export type DistributionRow = {
  /** Stable key. Usually a series identifier or a status read from the record. */
  readonly key: string;
  readonly label: string;
  /** The counted value, or null when this row has no measurement. */
  readonly value: number | null;
  /** Shown in place of a bar when `value` is null. Never rendered as a zero. */
  readonly reason?: string;
  /** Which of the three evidence tones this row carries, if any. */
  readonly tone?: 'observed' | 'declared' | 'unavailable';
  readonly note?: string;
  readonly series?: string;
};

export function Distribution({
  rows,
  denominator,
  denominatorNote,
  labelledBy,
}: {
  readonly rows: readonly DistributionRow[];
  /**
   * The whole every bar is drawn against. `null` draws no bar at all, which is
   * what an honest chart does when it has no whole to draw against.
   */
  readonly denominator: number | null;
  /** The sentence that names the denominator. Always shown when there are bars. */
  readonly denominatorNote: string;
  readonly labelledBy?: string;
}) {
  const scale = denominator !== null && denominator > 0 ? denominator : null;
  return (
    <div className="distribution">
      <ul className="bars" aria-labelledby={labelledBy}>
        {rows.map((row) => (
          <li
            className="bar-row"
            key={row.key}
            data-tone={row.tone ?? 'observed'}
            data-signal-series={row.series}
          >
            <span className="bar-label">{row.label}</span>
            <span className="bar-value mono">
              {row.value === null ? 'No measurement' : formatCount(row.value)}
            </span>
            {row.value === null || scale === null ? null : (
              <span
                className="bar"
                aria-hidden="true"
                style={{ '--fill': percent(row.value, scale) } as React.CSSProperties}
              />
            )}
            {row.value === null && row.reason !== undefined ? (
              <span className="bar-why">{row.reason}</span>
            ) : null}
            {row.note === undefined ? null : <span className="bar-why">{row.note}</span>}
          </li>
        ))}
      </ul>
      {scale === null ? null : <p className="cap bar-scale">{denominatorNote}</p>}
    </div>
  );
}

/**
 * Bar length as a percentage of the stated whole.
 *
 * Clamped at both ends so a value larger than the whole cannot draw past the
 * track and quietly hide that it exceeded it; the printed figure beside it is
 * the value either way.
 */
export function percent(value: number, denominator: number): string {
  if (denominator <= 0) return '0%';
  const ratio = Math.min(Math.max(value / denominator, 0), 1);
  return String(Math.round(ratio * 1000) / 10) + '%';
}
