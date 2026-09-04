import type { FieldCell, FieldObservedState } from '@/lib/home/dashboard.ts';

/**
 * The register, laid out as the wall of the room.
 *
 * The landing page draws one mark per registered application over a photograph
 * of a control room, fourteen to a row, spread across the crop the photograph
 * is taken from. The row length is layout, not data: it changes how the wall
 * is filled and nothing about what any mark says.
 *
 * The layout carries nothing. Marks are in the order the Publication lists
 * them, every mark is the same size, and a row and a column are a place on a
 * photograph rather than a reading. What a mark carries is which of the two
 * captured windows holds an Observation naming that application — the same
 * three states the field on `/network` draws — and nothing else.
 *
 * An application no Observation names is drawn like any other. Leaving it off
 * the wall would make the picture a drawing of the observed subset while it was
 * labelled the register.
 */

export type RoomMark = {
  readonly programId: string;
  readonly declaredHandle: string;
  readonly observed: FieldObservedState;
  readonly current: number;
  readonly previous: number;
  /** Horizontal position inside the photograph's crop, 0 to 1. */
  readonly u: number;
  /** Vertical position inside the photograph's crop, 0 to 1. */
  readonly v: number;
};

/** Marks to a row, taken from the prototype. */
export const ROOM_MARK_COLUMNS = 14;

export function roomMarks(cells: readonly FieldCell[]): readonly RoomMark[] {
  const rows = Math.max(1, Math.ceil(cells.length / ROOM_MARK_COLUMNS));
  const lastColumn = Math.max(1, ROOM_MARK_COLUMNS - 1);
  const lastRow = Math.max(1, rows - 1);
  return cells.map((cell, index) => ({
    programId: cell.programId,
    declaredHandle: cell.declaredHandle,
    observed: cell.observed,
    current: cell.current,
    previous: cell.previous,
    u: 0.05 + 0.9 * ((index % ROOM_MARK_COLUMNS) / lastColumn),
    v: 0.09 + 0.5 * (Math.floor(index / ROOM_MARK_COLUMNS) / lastRow),
  }));
}

/** What each mark state means, in the words the rest of the site uses. */
export const ROOM_MARK_STATE_TEXT: Readonly<Record<FieldObservedState, string>> = {
  current: 'Named by an Observation in the current window',
  previous_only: 'Named only in the previous window',
  none: 'Named by no Observation in either window',
};

/** The short form the hover label prints beside a declared handle. */
export const ROOM_MARK_STATE_SHORT: Readonly<Record<FieldObservedState, string>> = {
  current: 'Named this window',
  previous_only: 'Named last window',
  none: 'Not named in either window',
};
