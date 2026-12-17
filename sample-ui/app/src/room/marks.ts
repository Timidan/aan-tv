export type FieldObservedState = 'current' | 'previous_only' | 'none';
/** A wall other than the program register (the treasury's) names its own tones and hover text; without them a mark
 *  is drawn by `observed` alone, as before. */
export type MarkTone = 'bone' | 'unknown' | 'proof' | 'hollow';
export type FieldCell = { readonly programId: string; readonly declaredHandle: string; readonly observed: FieldObservedState; readonly current: number | null; readonly previous: number | null; readonly tone?: MarkTone; readonly tip?: string };

/** Position encodes no measurement. Keep every entry, including unknown readings. */
export type RoomMark = FieldCell & { readonly u: number; readonly v: number };

/** Marks to a row, taken from the prototype. */
export const ROOM_MARK_COLUMNS = 14;

export function roomMarks(cells: readonly FieldCell[]): readonly RoomMark[] {
  const cols = cells.length > 0 && cells.length < ROOM_MARK_COLUMNS ? Math.max(2, cells.length) : ROOM_MARK_COLUMNS;
  const rows = Math.max(1, Math.ceil(cells.length / cols));
  const lastColumn = Math.max(1, cols - 1);
  const lastRow = Math.max(1, rows - 1);
  return cells.map((cell, index) => ({
    ...cell,
    u: 0.05 + 0.9 * ((index % cols) / lastColumn),
    v: 0.09 + 0.5 * (Math.floor(index / cols) / lastRow),
  }));
}

/** The short form the hover label prints beside a declared handle. */
export const ROOM_MARK_STATE_SHORT: Readonly<Record<FieldObservedState, string>> = {
  current: 'Named this window',
  previous_only: 'Named last window',
  none: 'Not named in either window',
};
