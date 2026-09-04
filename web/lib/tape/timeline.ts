import type { TapeEntry } from '@/lib/api/observation.ts';

/**
 * The Tape, bucketed into equal spans of the current window.
 *
 * The Tape is a temporal record, so its first reading should be temporal. This
 * turns the page of Observations the interface returned into equal-length
 * buckets across the current window, which is the only shape that can be drawn
 * from a time series without inventing anything.
 *
 * The rules that keep the shape honest:
 *
 *   - **Equal, half-open buckets.** Every bucket is the same length and holds
 *     `[start, end)`, so a record on a boundary lands in exactly one bucket and
 *     nothing is counted twice.
 *   - **The window is the caller's.** Bucket bounds come from the window the
 *     Publication stated. Nothing is inferred from the records themselves, so
 *     an empty window still draws its full span rather than collapsing.
 *   - **Nothing is dropped silently.** A record outside the stated window — the
 *     previous window's rows travel on the same page — is counted in
 *     `outsideWindow` and stated, never folded into a bucket it does not
 *     belong to.
 *   - **This is a page, not a total.** These counts are of the Observations
 *     this page read, which is one page of the Tape. They are not the
 *     Publication's totals and must never be presented as them.
 */

export type TimelineBucket = {
  readonly key: string;
  readonly startIso: string;
  readonly endIso: string;
  readonly count: number;
};

export type Timeline = {
  readonly buckets: readonly TimelineBucket[];
  /** The largest bucket count, which is the only whole a bar is drawn against. */
  readonly peak: number;
  /** Records on this page whose time falls outside the stated window. */
  readonly outsideWindow: number;
  /** Records on this page carrying a time this runtime could not read. */
  readonly unreadableTime: number;
  readonly counted: number;
};

/** How many buckets a window of this length is divided into. */
const MIN_BUCKETS = 4;
const MAX_BUCKETS = 28;
const BUCKET_TARGET_MS = 24 * 60 * 60 * 1000;

export function bucketCountFor(spanMs: number): number {
  if (!Number.isFinite(spanMs) || spanMs <= 0) return MIN_BUCKETS;
  const whole = Math.round(spanMs / BUCKET_TARGET_MS);
  return Math.min(MAX_BUCKETS, Math.max(MIN_BUCKETS, whole));
}

export function buildTimeline(
  entries: readonly TapeEntry[],
  windowStart: string,
  windowEnd: string,
): Timeline | null {
  const start = Date.parse(windowStart);
  const end = Date.parse(windowEnd);
  // A window this runtime cannot read is not a window it may draw. The caller
  // states that in words rather than receiving an invented span.
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;

  const span = end - start;
  const size = bucketCountFor(span);
  const step = span / size;
  const counts = new Array<number>(size).fill(0);

  let outsideWindow = 0;
  let unreadableTime = 0;
  let counted = 0;

  for (const entry of entries) {
    const at = Date.parse(entry.observation.event.observedAt);
    if (!Number.isFinite(at)) {
      unreadableTime += 1;
      continue;
    }
    if (at < start || at >= end) {
      outsideWindow += 1;
      continue;
    }
    const index = Math.min(size - 1, Math.floor((at - start) / step));
    counts[index] = (counts[index] ?? 0) + 1;
    counted += 1;
  }

  const buckets: TimelineBucket[] = counts.map((count, index) => ({
    key: 'bucket-' + String(index),
    startIso: new Date(start + step * index).toISOString(),
    endIso: new Date(start + step * (index + 1)).toISOString(),
    count,
  }));

  return {
    buckets,
    peak: counts.reduce((largest, count) => (count > largest ? count : largest), 0),
    outsideWindow,
    unreadableTime,
    counted,
  };
}
