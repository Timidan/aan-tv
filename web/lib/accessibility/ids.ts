/**
 * Deterministic DOM ids.
 *
 * Server-rendered `aria-labelledby`, `aria-controls` and `aria-describedby`
 * targets must be stable across the server and client render, so ids are
 * derived from the value they label rather than from a counter.
 */

export function domId(...parts: readonly string[]): string {
  const slug = parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'aan' : 'aan-' + slug;
}
