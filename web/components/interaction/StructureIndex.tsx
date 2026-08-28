import { domId } from '@/lib/accessibility/ids.ts';
import {
  CLAIM_KIND_TEXT,
  type ClaimKind,
  type Explanation,
  type ExplanationClaim,
} from '@/lib/explanation/model.ts';

/**
 * What shapes this object contains, and where each one is stated.
 *
 * A complex interaction is hard to read as a wall of sentences. This index
 * names every shape the explainer found — fan-out, fan-in, a cycle, a repeated
 * pair, an unresolved participant, a context grouping — says how many times
 * each was found, and links to the sentence that states it.
 *
 * Every entry carries its boundary sentence beside its name, so a shape can
 * never be read as a motive, an outcome or a cause on the way past.
 *
 * The shapes come from the explainer's own validated claims. Nothing here reads
 * the graph and decides for itself what shape it is looking at.
 */

/**
 * The order shapes are listed in. It is fixed, so the same object presents its
 * structure the same way every time, and it puts the whole-object claims first.
 */
const STRUCTURE_ORDER: readonly ClaimKind[] = [
  'trace_overview',
  'window_summary',
  'quiet_window',
  'fan_out',
  'fan_in',
  'directed_cycle_witness',
  'repeated_directed_pair',
  'weak_components',
  'context_grouping',
  'unknown_participant',
  'same_declared_owner',
  'queued_observation',
  'expression_unavailable',
];

export type StructureEntry = {
  readonly kind: ClaimKind;
  readonly claims: readonly ExplanationClaim[];
};

/** Group the explanation's claims by shape, in the fixed presentation order. */
export function structureOf(explanation: Explanation): readonly StructureEntry[] {
  return STRUCTURE_ORDER
    .map((kind) => ({
      kind,
      claims: explanation.claims.filter((claim) => claim.kind === kind),
    }))
    .filter((entry) => entry.claims.length > 0);
}

export function StructureIndex({
  explanation,
  headingId = domId('structure'),
}: {
  readonly explanation: Explanation;
  readonly headingId?: string;
}) {
  const entries = structureOf(explanation);

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>What is in this object</h2>
        <p className="sec-ink prose">
          {'Each shape below was found by the explanation method in the observed records and is '
            + 'stated in the account underneath. A shape is a pattern in what was recorded. It is '
            + 'not a motive, an outcome, or a cause.'}
        </p>
      </div>

      {entries.length === 0 ? (
        <p className="sec-ink prose">
          {'This explanation carries no structured claim. The account below is what it does '
            + 'state, and nothing is filled in around it.'}
        </p>
      ) : (
        <ul className="limits">
          {entries.map((entry) => {
            const text = CLAIM_KIND_TEXT[entry.kind];
            const first = entry.claims[0];
            return (
              <li key={entry.kind}>
                <span className="cap">
                  {entry.claims.length === 1
                    ? text.label
                    : text.label + ' · ' + String(entry.claims.length) + ' found'}
                </span>
                <span>{text.boundary}</span>
                {first === undefined ? null : (
                  <span className="cap">
                    <a href={'#' + domId('claim', first.claimId)}>
                      {'Go to what the account says about this'}
                    </a>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
