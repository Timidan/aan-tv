import { Identifier } from '@/components/evidence/Identifier.tsx';
import type {
  EvidenceCatalogEntry,
  ExplanationLimitation,
  ExplanationSentence,
} from '@/lib/explanation/model.ts';

/**
 * One rendered sentence and the way to its evidence.
 *
 * The sentence text is exactly what the explanation method produced and
 * validated against the evidence it cites. Nothing here rewrites it. The
 * disclosure below it is the progressive-disclosure seam: a normal reader sees
 * a sentence, and one interaction reaches the references behind it without
 * leaving the page or needing script.
 *
 * Every sentence carries at least one evidence reference by contract, and each
 * reference is resolved through the explanation's own catalog so a reader is
 * shown what the reference points at rather than a bare opaque identifier.
 */
export function ExplanationSentenceItem({
  sentence,
  elementId,
  limitations,
  catalog,
  evidenceHref,
}: {
  readonly sentence: ExplanationSentence;
  /**
   * This element's own id, assigned by the panel rather than derived here.
   * One projection can state the same claim in two sections, so only the panel
   * knows which of them is the place the claim is made and therefore owns the
   * claim's anchor. Deriving it here produced the same id twice.
   */
  readonly elementId: string;
  /** Limitations of this explanation, indexed by the sentence's own ids. */
  readonly limitations: ReadonlyMap<string, ExplanationLimitation>;
  /** The explanation's evidence catalog, indexed by evidence reference id. */
  readonly catalog?: ReadonlyMap<string, EvidenceCatalogEntry> | undefined;
  /** Builds a link for a catalog entry that names a target this site serves. */
  readonly evidenceHref?:
    | ((target: { readonly kind: string; readonly id: string }) => string | null)
    | undefined;
}) {
  const applicable = sentence.limitationIds
    .map((id) => limitations.get(id))
    .filter((entry): entry is ExplanationLimitation => entry !== undefined);

  return (
    <li className="claim" id={elementId}>
      <div className="claim-head">
        <span className="claim-id dev-only">
          <Identifier value={sentence.claimId} label="Claim" head={6} tail={6} />
        </span>
        <span className="cap dev-only">{sentence.templateId}</span>
      </div>

      <p>{sentence.text}</p>

      <details className="disclosure">
        <summary>Evidence and limits</summary>
        <div className="disclosure-body">
          {applicable.length === 0 ? null : (
            <div>
              <span className="cap">What this cannot show</span>
              <ul className="limits">
                {applicable.map((limitation) => (
                  <li key={limitation.limitationId}>
                    <span className="cap">{limitation.code}</span>
                    <span>{limitation.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sentence.quotedSource.length === 0 ? null : (
            <div>
              <span className="cap">Quoted source data</span>
              <p className="sec-ink" style={{ fontSize: '13px' }}>
                Written by the registrant, not by AAN-TV. It is reproduced as quoted data and is
                never adopted as this product&rsquo;s own wording.
              </p>
              <dl>
                {sentence.quotedSource.map((segment) => (
                  <div className="kv" key={segment.evidenceRefId + segment.sourceField}>
                    <dt>{segment.sourceField}</dt>
                    <dd>
                      <q>{segment.value}</q>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div>
            <span className="cap">Evidence behind this sentence</span>
            <ul className="limits">
              {sentence.evidenceRefIds.map((refId) => (
                <EvidenceReference
                  key={refId}
                  refId={refId}
                  entry={catalog?.get(refId)}
                  evidenceHref={evidenceHref}
                />
              ))}
            </ul>
          </div>

          <div className="dev-only">
            <span className="cap">Sentence</span>
            <Identifier value={sentence.sentenceId} label="Sentence ID" head={8} tail={8} />
          </div>
        </div>
      </details>
    </li>
  );
}

function EvidenceReference({
  refId,
  entry,
  evidenceHref,
}: {
  readonly refId: string;
  readonly entry: EvidenceCatalogEntry | undefined;
  readonly evidenceHref?:
    | ((target: { readonly kind: string; readonly id: string }) => string | null)
    | undefined;
}) {
  if (entry === undefined) {
    return (
      <li>
        <span className="cap">Reference</span>
        <span>
          {'This reference is not in the explanation’s own catalog, so nothing is described '
            + 'for it here.'}
        </span>
        <span className="cap dev-only">
          <Identifier value={refId} label="Evidence reference" head={8} tail={8} />
        </span>
      </li>
    );
  }

  const target = entry.target !== null && entry.target.id !== '' && evidenceHref !== undefined
    ? evidenceHref(entry.target)
    : null;

  return (
    <li>
      <span className="cap">{entry.kind.split('_').join(' ')}</span>
      <span>{target === null ? entry.description : <a href={target}>{entry.description}</a>}</span>
      {entry.locator === null ? null : (
        <span className="cap dev-only">{entry.locator}</span>
      )}
      {entry.digest === null ? null : (
        <span className="cap dev-only">
          <Identifier value={entry.digest} label="Evidence digest" kind="proof" />
        </span>
      )}
      <span className="cap dev-only">
        <Identifier value={entry.evidenceRefId} label="Evidence reference" head={8} tail={8} />
      </span>
    </li>
  );
}
