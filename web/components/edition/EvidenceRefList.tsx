import { Identifier } from '@/components/evidence/Identifier.tsx';
import { evidenceRefHref, type EditorialEvidenceRef } from '@/lib/api/editorial.ts';
import type { AudienceKind } from '@/lib/explanation/model.ts';

/**
 * The evidence a piece of human copy names.
 *
 * Every reference carries the Publication it points into, so following one
 * lands a reader inside the Publication the copy was approved against rather
 * than inside whatever is current now. A reference this package cannot resolve
 * to one record is still listed, with its identifier, and is not a link: a link
 * that looks navigable and lands somewhere else is worse than no link.
 */
export function EvidenceRefList({
  refs,
  heading = 'Evidence references',
  audience,
}: {
  readonly refs: readonly EditorialEvidenceRef[];
  readonly heading?: string;
  /** The reader's projection, carried across every reference link. */
  readonly audience?: AudienceKind | undefined;
}) {
  if (refs.length === 0) {
    return (
      <p className="sec-ink" style={{ fontSize: '13.5px' }}>
        This record names no evidence reference.
      </p>
    );
  }

  return (
    <div className="proof-block">
      <span className="cap">{heading}</span>
      <ul className="limits">
        {refs.map((ref) => {
          const target = evidenceRefHref(ref, audience);
          return (
            <li key={ref.kind + ':' + ref.id}>
              <span className="cap">{ref.kind.split('_').join(' ')}</span>
              <span>
                {target === null ? ref.label : <a href={target}>{ref.label}</a>}
              </span>
              {target === null ? (
                <span className="cap">
                  This reference has no surface here. It is quoted by its identifier.
                </span>
              ) : null}
              <span className="cap dev-only">
                <Identifier value={ref.id} label={ref.kind + ' identifier'} head={8} tail={8} />
                {' in '}
                <Identifier value={ref.publicationId} label="Publication" kind="proof" />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
