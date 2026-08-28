/**
 * Identifier presentation.
 *
 * Truncation is display only. Every shortened value keeps its full form in the
 * accessible name, so a screen reader and a copy action always carry the whole
 * identifier. A shortened value is never an identifier.
 */

export const SHORTENED_ELLIPSIS = '…';

export type ShortenedIdentifier = {
  /** What is shown on screen. Presentational only. */
  readonly display: string;
  /** The complete value. Always used for accessible names and copying. */
  readonly full: string;
  readonly shortened: boolean;
};

/**
 * Shorten a long opaque identifier to a readable head and tail. A prefix such
 * as `pub_`, `obs_` or `trace_` stays attached to the head so the kind of
 * identifier remains legible.
 */
export function shortenIdentifier(value: string, head = 8, tail = 8): ShortenedIdentifier {
  const separator = value.indexOf('_');
  const prefix = separator > 0 ? value.slice(0, separator + 1) : '';
  const body = value.slice(prefix.length);
  if (body.length <= head + tail + 1) return { display: value, full: value, shortened: false };
  return {
    display: prefix + body.slice(0, head) + SHORTENED_ELLIPSIS + body.slice(-tail),
    full: value,
    shortened: true,
  };
}

/** A SHA-256 digest, shortened for reading but never for comparison. */
export function shortenDigest(value: string): ShortenedIdentifier {
  return shortenIdentifier(value, 8, 8);
}
