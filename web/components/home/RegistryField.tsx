import { domId } from '@/lib/accessibility/ids.ts';
import { formatCount } from '@/lib/format/measure.ts';
import {
  fieldStateCounts,
  type FieldCell,
  type FieldObservedState,
} from '@/lib/home/dashboard.ts';

/**
 * The registry, drawn as one cell per registered application.
 *
 * This is the Control Room's field: the whole captured registry at once, in the
 * order the Publication listed it, with every cell the same size. What a cell
 * carries is which of the two captured windows holds an Observation naming that
 * application, and nothing else.
 *
 * What the field is careful not to become:
 *
 *   - **Not an ordering.** Cells are in Publication order. Nothing is moved to
 *     the front for having a larger count, so position carries no meaning.
 *   - **Not a size.** Every cell is identical in area. A count is written into
 *     the cell's own text rather than drawn as an amount, so a busy application
 *     cannot look like a bigger one.
 *   - **Not a verdict.** The three states are measurements over two captured
 *     windows. An application no Observation names is a measured result of the
 *     capture, not a fault, not a silence and not a claim about all time.
 *   - **Not the declaration.** The registry's self-authored lifecycle status
 *     rides in the cell's text but never in its colour, because that field is
 *     what an application says about itself and this field is what was seen.
 *     The declarations are drawn separately, under their own name.
 *
 * A field of all-quiet cells is a complete, valid picture. It renders exactly
 * like any other field, with its counts stated, rather than collapsing into an
 * empty state.
 *
 * The cells and the key that reads them are separate exports because Home draws
 * the field as the whole opening screen: the cells become the wall behind the
 * headline and the key stands along the foot of it. They are still one figure
 * on any surface that wants them together, and no surface may draw the cells
 * without the key, because a field with no key is a texture rather than a
 * reading.
 */

/**
 * How many columns to draw `count` equal cells in so that they cover a space of
 * the given width-to-height ratio without any of them leaving it.
 *
 * This is a layout decision and carries no reading: the cells are still in
 * Publication order and every one is still exactly the same size as every
 * other. It exists so that a registry of any size is drawn whole.
 */
function fieldColumns(count: number, ratio: number): number {
  if (count <= 0) return 1;
  return Math.max(1, Math.ceil(Math.sqrt(count * ratio)));
}

const STATE_TEXT: Readonly<Record<FieldObservedState, string>> = {
  current: 'Named by an Observation in the current window',
  previous_only: 'Named only in the previous window',
  none: 'Named by no Observation in either window',
};

/**
 * The cells alone.
 *
 * `captionHidden` keeps the caption in the accessibility tree while taking it
 * out of the drawing, for the one composition — the opening screen — where the
 * cells are the background and the caption is printed with the key instead.
 */
export function RegistryCells({
  cells,
  headingId,
  captionHidden = false,
  fill = false,
}: {
  readonly cells: readonly FieldCell[];
  readonly headingId: string;
  readonly captionHidden?: boolean;
  /**
   * Lay the cells out to cover the space they are given rather than to wrap at
   * a fixed cell size. The column count is chosen from how many cells there
   * are, so every one of them is drawn and none is pushed out of view — which
   * is the only property that matters, since the grid carries no meaning.
   */
  readonly fill?: boolean;
}) {
  const style = fill
    ? ({
      '--field-cols': String(fieldColumns(cells.length, 1.75)),
      '--field-cols-narrow': String(fieldColumns(cells.length, 0.62)),
    } as React.CSSProperties)
    : undefined;
  return (
    <figure className="field-figure" data-fill={fill ? 'true' : undefined} style={style}>
      <figcaption className={captionHidden ? 'sr-only' : 'cap'} id={headingId}>
        The captured registry, one cell per registered application
      </figcaption>

      {cells.length === 0 ? (
        <p className="sec-ink">
          {'The captured registry holds no registered application at this cutoff. That is what '
            + 'the capture recorded, not a read that did not complete.'}
        </p>
      ) : (
        <ul className="cell-field" aria-labelledby={headingId}>
          {cells.map((cell) => (
            <li className="cell" key={cell.programId} data-observed={cell.observed}>
              <span className="sr-only">
                {cell.declaredHandle + '. ' + STATE_TEXT[cell.observed] + '. Current window '
                  + formatCount(cell.current) + ', previous window '
                  + formatCount(cell.previous)
                  + '. Declared lifecycle status ' + cell.lifecycleStatus + '.'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

/** What the three cell states mean, and how many cells carry each one. */
export function RegistryKey({
  cells,
  networkHref,
}: {
  readonly cells: readonly FieldCell[];
  readonly networkHref: string;
}) {
  const counts = fieldStateCounts(cells);
  return (
    <div className="field-read">
      <ul className="field-key">
        {(['current', 'previous_only', 'none'] as const).map((state) => (
          <li key={state} data-observed={state}>
            <span className="key-cell" aria-hidden="true" />
            <span className="key-text">
              <span className="mono">{formatCount(counts[state])}</span>
              {' ' + STATE_TEXT[state].toLowerCase()}
            </span>
          </li>
        ))}
      </ul>

      <p className="cap field-note">
        {'Cells are in the order the Publication lists them and are all the same size. '
          + 'Position and area carry nothing. '}
        <a href={networkHref}>Open the complete network</a>
      </p>
    </div>
  );
}

/** The cells and their key together, for a surface that draws them as one block. */
export function RegistryField({
  cells,
  networkHref,
  headingId = domId('control-room-field'),
}: {
  readonly cells: readonly FieldCell[];
  readonly networkHref: string;
  readonly headingId?: string;
}) {
  return (
    <div className="field-block">
      <RegistryCells cells={cells} headingId={headingId} />
      <RegistryKey cells={cells} networkHref={networkHref} />
    </div>
  );
}

export { STATE_TEXT as FIELD_STATE_TEXT };
