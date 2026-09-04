import { domId } from '@/lib/accessibility/ids.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * A grid of one cell per record, coloured by the state the record carries.
 *
 * This is the field shape generalised: the whole set at once, in the order it
 * was read, every cell the same size, so the composition of a set is legible
 * before any single row is. Coverage uses it for probed capabilities; the
 * interface surfaces use it for routes.
 *
 * The same rules the registry field keeps:
 *
 *   - **Not an ordering.** Cells are in the caller's order, which is the order
 *     the read returned. Position carries nothing.
 *   - **Not a size.** Every cell is identical in area, so no record can look
 *     larger than another.
 *   - **Not a verdict.** A state is what the record recorded about itself. It
 *     is never a judgment this product formed.
 *
 * Every cell names itself for a reader who cannot see it, and the key beneath
 * states how many cells carry each state, so the picture and the counts are the
 * same fact stated twice rather than a shape with no figures.
 */

export type MatrixCell = {
  readonly key: string;
  /** The state token this cell carries, used for its lane and its key row. */
  readonly state: string;
  /** What this cell is, read aloud in full. */
  readonly name: string;
  /** One line stating what the state means for this cell. */
  readonly meaning: string;
};

export function StateMatrix({
  cells,
  caption,
  stateOrder,
  stateText,
  emptySentence,
  headingId = domId('matrix'),
  footer,
}: {
  readonly cells: readonly MatrixCell[];
  readonly caption: string;
  /** The states this matrix draws a key row for, in the caller's order. */
  readonly stateOrder: readonly string[];
  readonly stateText: Readonly<Record<string, string>>;
  readonly emptySentence: string;
  readonly headingId?: string;
  readonly footer?: React.ReactNode;
}) {
  const counts = new Map<string, number>(stateOrder.map((state) => [state, 0]));
  for (const cell of cells) counts.set(cell.state, (counts.get(cell.state) ?? 0) + 1);

  return (
    <figure className="field-figure">
      <figcaption className="cap" id={headingId}>{caption}</figcaption>

      {cells.length === 0 ? (
        <p className="sec-ink">{emptySentence}</p>
      ) : (
        <ul className="cell-field" aria-labelledby={headingId}>
          {cells.map((cell) => (
            <li className="cell" key={cell.key} data-state={cell.state}>
              <span className="sr-only">{cell.name + '. ' + cell.meaning}</span>
            </li>
          ))}
        </ul>
      )}

      <ul className="field-key">
        {stateOrder.map((state) => (
          <li key={state} data-state={state}>
            <span className="key-cell" aria-hidden="true" />
            <span className="key-text">
              <span className="mono">{formatCount(counts.get(state) ?? 0)}</span>
              {' ' + (stateText[state] ?? state.split('_').join(' '))}
            </span>
          </li>
        ))}
      </ul>

      {footer === undefined ? null : <p className="cap field-note">{footer}</p>}
    </figure>
  );
}
