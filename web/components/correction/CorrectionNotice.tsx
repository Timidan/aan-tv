import { Identifier } from '@/components/evidence/Identifier.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { Correction } from '@/lib/api/editorial.ts';

/**
 * This Publication carries a correction for earlier evidence.
 *
 * A correction is only ever published against the predecessor of the
 * Publication that carries it: the interface refuses to build one any other
 * way. So this notice is not a warning about the Publication a reader is
 * looking at. It says that the operator found something wrong in an earlier
 * Publication and published the correction inside this one.
 *
 * The corrected Publication is named and linked, and its bytes are untouched.
 * An immutable record is not edited by being corrected: it still verifies
 * against the same hash, and what changed is that a later Publication carries a
 * signed statement about it.
 *
 * The notice appears above the evidence rather than beside it, because a reader
 * needs to know before they read.
 *
 * `disputed` and operator-raised are different states and are labelled apart. A
 * correction that names a public case says a challenge produced it; a
 * correction with no case says the operator found it another way.
 */
export function CorrectionNotice({
  corrections,
  correctionsHref,
  targetHref,
  headingId = domId('correction-notice'),
}: {
  /** Corrections the Publication currently being read carries. */
  readonly corrections: readonly Correction[];
  readonly correctionsHref: string;
  /** Where a reader goes to read the Publication a correction targets. */
  readonly targetHref: (publicationId: string) => string;
  readonly headingId?: string;
}) {
  if (corrections.length === 0) return null;

  const disputed = corrections.filter((correction) => correction.disputeCaseId !== null);
  const targets = [...new Set(corrections.map((correction) => correction.targetPublicationId))];

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Correction carried by this Publication</h2>
      </div>
      <StateBlock
        heading={corrections.length === 1
          ? 'This Publication carries a correction for earlier evidence'
          : 'This Publication carries ' + String(corrections.length)
            + ' corrections for earlier evidence'}
        tone="withheld"
        marker={
          <p className="withheld">
            {disputed.length > 0
              ? 'Carries a correction · raised as a dispute'
              : 'Carries a correction'}
          </p>
        }
      >
        <p>
          {'A correction is published against an earlier Publication, not against the one that '
            + 'carries it. Nothing below is a statement about the evidence on this page.'}
        </p>

        <p>
          {targets.length === 1 ? 'The corrected Publication is ' : 'The corrected Publications are '}
          {targets.map((publicationId, index) => (
            <span key={publicationId}>
              {index === 0 ? '' : ', '}
              <a href={targetHref(publicationId)}>
                <Identifier value={publicationId} label="Corrected Publication" kind="proof" />
              </a>
            </span>
          ))}
          {'. Its bytes have not changed. It was not edited, it still verifies against the same '
            + 'hash, and it remains readable exactly as it was published.'}
        </p>

        <ul className="limits">
          {corrections.map((correction) => (
            <li key={correction.correctionId}>
              <span className="cap">
                {correction.reason.split('_').join(' ')}
                {correction.disputeCaseId === null
                  ? ' · raised by the operator'
                  : ' · raised as a dispute'}
              </span>
              <span>{correction.summary}</span>
              {correction.disputeCaseId === null ? null : (
                <span className="cap">{'Public case ' + correction.disputeCaseId}</span>
              )}
              <span className="cap dev-only">
                <Identifier value={correction.correctionId} label="Correction" head={8} tail={8} />
                {' corrects '}
                <Identifier
                  value={correction.targetPublicationId}
                  label="Corrected Publication"
                  kind="proof"
                />
              </span>
            </li>
          ))}
        </ul>

        <p className="cap">
          <a href={correctionsHref}>Read the corrections in full</a>
        </p>
      </StateBlock>
    </section>
  );
}
