import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * A long opaque value: a Publication ID, an observation ID, a SHA-256.
 *
 * Shortened for reading, complete in the accessible name and in `title`.
 * Truncation is display only and is never an identifier.
 *
 * The spoken label and the whole value are excluded from a selection, so
 * copying the visible text yields the shortened form alone rather than that
 * form followed by "Program ID: 0x…". The whole value stays in `title`, in the
 * accessible name, and in the developer projection.
 */
export function Identifier({
  value,
  label,
  kind = 'plain',
  head = 8,
  tail = 8,
}: {
  readonly value: string;
  /** What this identifier is, spoken before the value. */
  readonly label: string;
  /** `proof` tints digests with the proof colour, which always carries a label. */
  readonly kind?: 'plain' | 'proof';
  readonly head?: number;
  readonly tail?: number;
}) {
  const short = shortenIdentifier(value, head, tail);
  const className = kind === 'proof' ? 'hash' : 'mono';

  if (!short.shortened) {
    return (
      <code className={className}>
        <span className="sr-only">{label + ': '}</span>
        {value}
      </code>
    );
  }

  return (
    <code className={className} title={value}>
      <span aria-hidden="true">{short.display}</span>
      <span className="sr-only">{label + ': ' + value}</span>
    </code>
  );
}
