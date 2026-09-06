import { readableInstant } from '@/lib/format/time.ts';

/**
 * One exact instant, set twice.
 *
 * The reading form leads — `28 Aug 2026 · 14:25:42 UTC` — and the ISO value it
 * was built from stays in the `datetime` attribute, where a machine reads it,
 * and in the developer projection, where a person checking bytes against the
 * Publication reads it.
 *
 * Nothing here is relative. A Publication is signed and immutable, so a phrase
 * like "4 hours ago" would drift away from evidence that never moved. The one
 * place this product says an age out loud is the Live Monitor's own clock, and
 * that is labelled as the monitor's.
 */
export function Instant({
  value,
  showIso = true,
}: {
  readonly value: string;
  /** Print the ISO form beside it in the developer projection. */
  readonly showIso?: boolean;
}) {
  return (
    <>
      <time dateTime={value}>{readableInstant(value)}</time>
      {showIso ? <span className="cap mono dev-only">{value}</span> : null}
    </>
  );
}
