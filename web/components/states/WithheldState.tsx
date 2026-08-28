import { StateBlock } from '@/components/states/StateBlock.tsx';
import { INTEGRITY_LANGUAGE } from '@/lib/provenance/integrity.ts';

/**
 * The read interface could not verify what this surface asked for.
 *
 * Nothing from it is rendered. Evidence the read interface could not verify is
 * not shown as otherwise normal content with a warning attached; there is no
 * third state between verified and withheld.
 *
 * The heading names the state, not a cause. The read interface withholds under
 * one problem type for a signature that did not verify, a checksum or inventory
 * it could not confirm, schema or file bytes missing from the verified
 * inventory, and a Publication with no Observation Trace entry point. It does
 * not distinguish them, so this state cannot say *signature* — that would put a
 * cryptographic verdict on the page that no cryptography necessarily produced.
 */
export function WithheldState({
  heading = 'Evidence could not be verified',
  detail,
}: {
  readonly heading?: string;
  readonly detail?: string;
}) {
  return (
    <StateBlock
      heading={heading}
      tone="withheld"
      marker={<p className="withheld">Evidence withheld</p>}
    >
      <p>{INTEGRITY_LANGUAGE.withheld}</p>
      <p className="cap">No publication ID · no window · no claims</p>
      <p className="sec-ink dev-only" style={{ fontSize: '13px' }}>
        {INTEGRITY_LANGUAGE.serverSide}
      </p>
      {detail === undefined ? null : (
        <p className="sec-ink dev-only" style={{ fontSize: '13px' }}>
          {detail}
        </p>
      )}
    </StateBlock>
  );
}
