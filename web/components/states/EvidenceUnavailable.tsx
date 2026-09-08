import { StateBlock } from '@/components/states/StateBlock.tsx';
import { UNAVAILABLE_TEXT, type Unavailable } from '@/lib/api/result.ts';
import { INTEGRITY_LANGUAGE } from '@/lib/provenance/integrity.ts';

/**
 * A read that produced no evidence. Withheld evidence is one shape; every
 * other reason is the other. Neither is ever drawn as a zero.
 */
export function EvidenceUnavailable({
  result,
  heading,
  what,
}: {
  readonly result: Unavailable;
  readonly heading: string;
  /** What could not be read, in the product's words. */
  readonly what: string;
}) {
  if (result.reason === 'evidence_withheld') {
    return (
      <StateBlock
        heading="Evidence could not be verified"
        tone="withheld"
        marker={<p className="withheld">Evidence withheld</p>}
      >
        <p>{INTEGRITY_LANGUAGE.withheld}</p>
        <p className="cap">No publication ID · no window · no claims</p>
      </StateBlock>
    );
  }
  const withheld = result.reason === 'publication_boundary_mismatch'
    || result.reason === 'contract_mismatch';
  return (
    <StateBlock
      heading={heading}
      tone={withheld ? 'withheld' : 'unknown'}
      marker={
        <p className={withheld ? 'withheld' : 'mono sec-ink'}>
          {withheld ? 'Evidence withheld' : 'Unavailable'}
        </p>
      }
    >
      <p>{what}</p>
      <p>{UNAVAILABLE_TEXT[result.reason]}</p>
      <p>
        No count, window or claim is shown in its place. A read that did not produce evidence is
        never converted into a zero.
      </p>
    </StateBlock>
  );
}
