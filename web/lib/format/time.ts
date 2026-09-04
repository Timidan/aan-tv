/**
 * Time presentation.
 *
 * Every rendered instant is the exact UTC value the interface returned. No
 * timestamp is reformatted into a local zone, rounded, or turned into a
 * relative phrase on an evidence surface: two clocks are already in play, and a
 * reformatted third reading would invite a third interpretation.
 *
 * Relative age is computed for exactly one purpose, and it is labelled as such:
 * saying how long ago the Live Monitor last wrote its own document.
 */

export type MonitorFreshness =
  | { readonly state: 'reporting'; readonly ageMs: number }
  | { readonly state: 'stale'; readonly ageMs: number; readonly maxAgeMs: number }
  | { readonly state: 'unknown'; readonly reason: 'unparsable_timestamp' };

/** The exact UTC string, unchanged. Suitable for both text and `datetime`. */
export function evidenceTimestamp(value: string): string {
  return value;
}

/**
 * Compare a Live Monitor `observed_at` with a reference instant.
 *
 * This describes the monitor only. A stale monitor says nothing about any
 * Publication: published evidence is immutable and does not decay.
 */
export function monitorFreshness(
  observedAt: string,
  now: Date,
  maxAgeMs: number,
): MonitorFreshness {
  const observed = Date.parse(observedAt);
  if (Number.isNaN(observed)) return { state: 'unknown', reason: 'unparsable_timestamp' };
  const ageMs = Math.max(0, now.getTime() - observed);
  return ageMs > maxAgeMs ? { state: 'stale', ageMs, maxAgeMs } : { state: 'reporting', ageMs };
}

/** Whole-unit duration wording, used only for monitor age and window length. */
export function describeDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return plural(seconds, 'second');
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return plural(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return plural(hours, 'hour');
  return plural(Math.floor(hours / 24), 'day');
}

function plural(value: number, unit: string): string {
  return String(value) + ' ' + unit + (value === 1 ? '' : 's');
}

/** Whole days in a captured window, from its own duration rather than from copy. */
export function windowDays(window: { readonly durationMs: number }): number {
  return Math.round(window.durationMs / 86_400_000);
}

/**
 * How a captured window is named on a surface: `Current 14-day window`.
 *
 * The length is read from the Publication's window record. No surface writes
 * the number, so a Publication built with a different trailing window names
 * itself correctly without a copy change.
 */
export function windowLabel(
  window: { readonly durationMs: number },
  kind: 'current' | 'previous',
): string {
  return (kind === 'current' ? 'Current ' : 'Previous ') + String(windowDays(window)) + '-day window';
}
