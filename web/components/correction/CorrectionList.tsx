import { Identifier } from '@/components/evidence/Identifier.tsx';
import { EvidenceRefList } from '@/components/edition/EvidenceRefList.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { CORRECTION_REASON_TEXT, type Correction } from '@/lib/api/editorial.ts';
import type { AudienceKind } from '@/lib/explanation/model.ts';

/**
 * Corrections, and what a correction is.
 *
 * A correction never edits published bytes. The corrected Publication stays
 * exactly as it was signed, and the correction is an immutable record naming it
 * and saying what was wrong. A correction is always carried by a later
 * Publication and always names that Publication's predecessor, so reading it
 * moves a reader backwards to the corrected evidence.
 *
 * There is no forward link on the corrected Publication, and none is invented
 * here. Those bytes are sealed and were signed before the correction existed;
 * a pointer added to them afterwards would be a mutable field on an immutable
 * record, which is the one thing this product cannot publish.
 */

export const SUPERSESSION_SENTENCE =
  'A correction does not edit the Publication it names. Those bytes and their hashes are unchanged and still verify. The correction is a separate immutable record, carried by a later Publication and naming the one before it.';

export function CorrectionList({
  corrections,
  heading = 'Corrections',
  emptySentence = 'This Publication carries no correction.',
  publicationHref,
  audience,
  headingId = domId('corrections', heading),
}: {
  readonly corrections: readonly Correction[];
  readonly heading?: string;
  readonly emptySentence?: string;
  /** Links a Publication identifier to a surface pinned to that Publication. */
  readonly publicationHref?: ((publicationId: string) => string) | undefined;
  /** The reader's projection, carried across every evidence reference link. */
  readonly audience?: AudienceKind | undefined;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{heading}</h2>
        <p className="sec-ink prose">{SUPERSESSION_SENTENCE}</p>
      </div>

      {corrections.length === 0 ? (
        <p className="sec-ink prose">{emptySentence}</p>
      ) : (
        <ul className="claims">
          {corrections.map((correction) => (
            <li className="claim" key={correction.correctionId}>
              <div className="claim-head">
                <span className="tag tag-correction">Correction</span>
                <span className="tag">{correction.reason.split('_').join(' ')}</span>
                <span className="claim-id dev-only">
                  <Identifier
                    value={correction.correctionId}
                    label="Correction"
                    head={6}
                    tail={6}
                  />
                </span>
              </div>

              <p>{correction.summary}</p>
              <p className="sec-ink" style={{ fontSize: '13.5px' }}>
                {CORRECTION_REASON_TEXT[correction.reason]}
              </p>

              <dl className="kv-columns">
                <div className="kv">
                  <dt>Corrects the earlier Publication</dt>
                  <dd>
                    {publicationHref === undefined
                      ? (
                        <Identifier
                          value={correction.targetPublicationId}
                          label="Corrected Publication"
                          kind="proof"
                        />
                      )
                      : (
                        <a href={publicationHref(correction.targetPublicationId)}>
                          <Identifier
                            value={correction.targetPublicationId}
                            label="Corrected Publication"
                            kind="proof"
                          />
                        </a>
                      )}
                  </dd>
                </div>
                <div className="kv">
                  <dt>Approved by</dt>
                  <dd>
                    {correction.approval.approvedBy}
                    {' · '}
                    <time dateTime={correction.approval.approvedAt}>
                      {correction.approval.approvedAt}
                    </time>
                  </dd>
                </div>
                {correction.disputeCaseId === null ? null : (
                  <div className="kv">
                    <dt>Public case</dt>
                    <dd>{correction.disputeCaseId}</dd>
                  </div>
                )}
                <div className="kv dev-only">
                  <dt>Approved content · SHA-256</dt>
                  <dd>
                    <Identifier
                      value={correction.approval.contentSha256}
                      label="Approved content hash"
                      kind="proof"
                    />
                  </dd>
                </div>
              </dl>

              <EvidenceRefList
                refs={correction.evidenceRefs}
                heading="Evidence this correction names"
                audience={audience}
              />

              <details className="disclosure dev-only">
                <summary>Correction source</summary>
                <div className="disclosure-body">
                  <span className="cap">{correction.sourcePath}</span>
                  <pre className="cmd">{correction.sourceText}</pre>
                  <span className="cap">Source · SHA-256</span>
                  <Identifier
                    value={correction.sourceSha256}
                    label="Correction source hash"
                    kind="proof"
                  />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
