import { Identifier } from '@/components/evidence/Identifier.tsx';
import { ExplanationSentenceItem } from '@/components/explanation/ExplanationSentenceItem.tsx';
import { LimitationList } from '@/components/explanation/LimitationList.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type {
  AudienceKind,
  Explanation,
  ExplanationSentence,
  ExplanationView,
} from '@/lib/explanation/model.ts';
import { TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';

type PlacedSentence = {
  readonly sentence: ExplanationSentence;
  readonly elementId: string;
};

/**
 * Give every rendered sentence one id, and give each claim's anchor to exactly
 * one of them.
 *
 * A projection may state the same claim in more than one section: a claim
 * summarised at the top and restated under unknowns is one claim seen twice.
 * Deriving the element id from the claim alone therefore put the same id on two
 * elements, and a duplicate id is not a cosmetic problem. An in-page link, an
 * `aria-labelledby` reference and an assistive technology's own navigation all
 * resolve a duplicate to whichever element the document happens to reach first,
 * so the structure index above could send a reader to a restatement instead of
 * to the place the claim is made.
 *
 * The first section that states a claim keeps `aan-claim-<claimId>`, which is
 * the target the structure index links to and the place the claim is made. A
 * restatement is addressed by its own sentence id instead, so it stays
 * linkable and cannot collide. Uniqueness is then established against every id
 * already handed out, because nothing in the contract promises that two
 * sentences carry different sentence ids.
 */
function placeSentences(view: ExplanationView): readonly (readonly PlacedSentence[])[] {
  const claimed = new Set<string>();
  const used = new Set<string>();

  return view.sections.map((section) => section.sentences.map((sentence) => {
    const base = claimed.has(sentence.claimId)
      ? domId('claim', sentence.claimId, 'restated', sentence.sentenceId)
      : domId('claim', sentence.claimId);
    claimed.add(sentence.claimId);

    let elementId = base;
    for (let attempt = 2; used.has(elementId); attempt += 1) {
      elementId = base + '-' + String(attempt);
    }
    used.add(elementId);
    return { sentence, elementId };
  }));
}

/**
 * A complete explanation, projected for one audience.
 *
 * Both projections carry the same claims in the same order; only the number of
 * sections and the density of identifiers differ. A normal reader is not shown
 * a shorter truth, and a developer is not shown a different one.
 */
export function ExplanationPanel({
  explanation,
  audience,
  evidenceHref,
  headingId = domId('explanation', explanation.explanationId),
}: {
  readonly explanation: Explanation;
  readonly audience: AudienceKind;
  /** Builds a link for an evidence-catalog entry that names a target this site serves. */
  readonly evidenceHref?:
    | ((target: { readonly kind: string; readonly id: string }) => string | null)
    | undefined;
  readonly headingId?: string;
}) {
  const view = explanation.views[audience];
  const limitations = new Map(
    explanation.limitations.map((limitation) => [limitation.limitationId, limitation]),
  );
  const catalog = new Map(
    explanation.evidenceCatalog.map((entry) => [entry.evidenceRefId, entry]),
  );
  const placed = placeSentences(view);

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Explanation</h2>
        <ExplanationSubjectLine explanation={explanation} />
      </div>

      {view.sections.map((section, sectionIndex) => {
        const sectionId = headingId + '-' + section.name;
        const sentences = placed[sectionIndex] ?? [];
        return (
          <section key={section.name} aria-labelledby={sectionId}>
            <div className="region-head">
              <h3 id={sectionId}>{section.heading}</h3>
            </div>
            {sentences.length === 0 ? (
              <p className="sec-ink prose">
                This explanation has nothing in this section. The section is shown so its absence is
                visible rather than silent.
              </p>
            ) : (
              <ul className="claims">
                {sentences.map((entry) => (
                  <ExplanationSentenceItem
                    key={entry.elementId}
                    elementId={entry.elementId}
                    sentence={entry.sentence}
                    limitations={limitations}
                    catalog={catalog}
                    evidenceHref={evidenceHref}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <LimitationList limitations={explanation.limitations} />

      <div className="proof-block dev-only">
        <span className="cap">Explanation identity</span>
        <Identifier value={explanation.explanationId} label="Explanation ID" />
        <span className="cap">Explanation · SHA-256</span>
        <Identifier
          value={explanation.explanationSha256}
          label="Explanation hash"
          kind="proof"
        />
      </div>
    </section>
  );
}

function ExplanationSubjectLine({ explanation }: { readonly explanation: Explanation }) {
  const subject = explanation.subject;
  if (subject.kind === 'network_window') {
    return (
      <p className="sec-ink prose">
        {'Covers the ' + subject.windowKind + ' window, '}
        <time dateTime={subject.start}>{subject.start}</time>
        {' to '}
        <time dateTime={subject.end}>{subject.end}</time>
        {', half-open.'}
      </p>
    );
  }
  const kind = TRACE_KIND_TEXT[subject.traceKind];
  return (
    <p className="sec-ink prose">
      {kind.label + '. ' + kind.meaning + ' Observed in the ' + subject.windowKind + ' window.'}
    </p>
  );
}
