import { domId } from '@/lib/accessibility/ids.ts';
import type { ExplanationLimitation } from '@/lib/explanation/model.ts';

/**
 * Everything this explanation cannot show.
 *
 * Limitations are always present, never collapsed behind a control that could
 * be left closed, and carry the reviewed sentence from the explanation method
 * verbatim.
 */
export function LimitationList({
  limitations,
  headingId = domId('limitations'),
}: {
  readonly limitations: readonly ExplanationLimitation[];
  readonly headingId?: string;
}) {
  if (limitations.length === 0) return null;

  return (
    <section aria-labelledby={headingId}>
      <div className="region-head">
        <h3 id={headingId}>Limits of this account</h3>
      </div>
      <ul className="limits">
        {limitations.map((limitation) => (
          <li key={limitation.limitationId}>
            <span className="cap">{limitation.code}</span>
            <span>{limitation.text}</span>
            <span className="cap dev-only">
              {limitation.evidenceRefIds.length === 1
                ? '1 evidence reference'
                : String(limitation.evidenceRefIds.length) + ' evidence references'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
