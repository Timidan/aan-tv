import { domId } from '@/lib/accessibility/ids.ts';
import {
  INTEGRITY_LANGUAGE,
  OFFLINE_VERIFICATION_COMMANDS,
  RECOMPUTE_MEANING,
} from '@/lib/provenance/integrity.ts';

/**
 * What a verified signature does and does not mean.
 *
 * The two sentences travel together by construction: this component renders
 * `proves` and `doesNotProve` in the same block, so no surface can state that a
 * Publication verified without also stating what verification does not mean.
 */
export function IntegrityStatement({
  verified,
  headingId = domId('integrity'),
}: {
  /**
   * The read interface's verdict for the selected Publication. A surface only
   * reaches this component after evidence was returned, which the interface
   * does only for a Publication that verified under its configured key.
   */
  readonly verified: boolean;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Integrity</h2>
        <p className="cap">Checked against a key held outside this bundle</p>
      </div>

      <div className="proof-block">
        <div className="idline">
          {verified ? (
            <span className="tag tag-proof">Signature verified · trusted external key</span>
          ) : (
            <span className="tag tag-unknown">Verification verdict not read</span>
          )}
        </div>
        <p className="normal-only prose" style={{ fontSize: '14.5px' }}>
          {INTEGRITY_LANGUAGE.proves}
        </p>
        <p className="dev-only sec-ink" style={{ fontSize: '13.5px' }}>
          {INTEGRITY_LANGUAGE.trustAnchor}
        </p>
      </div>

      <div className="proof-block">
        <span className="cap">What this signature does not mean</span>
        <p className="prose" style={{ fontSize: '14.5px' }}>
          {INTEGRITY_LANGUAGE.doesNotProve}
        </p>
        <p className="sec-ink" style={{ fontSize: '13.5px' }}>
          {INTEGRITY_LANGUAGE.serverSide}
        </p>
      </div>

      <div className="proof-block">
        <span className="cap">Check it yourself</span>
        <p className="sec-ink prose" style={{ fontSize: '13.5px' }}>
          Neither command relies on this page. Both need a public key you obtained through a
          channel this deployment does not control.
        </p>
        {OFFLINE_VERIFICATION_COMMANDS.map((entry) => (
          <div key={entry.label} className="proof-block">
            <span className="cap">{entry.label}</span>
            <pre className="cmd">{entry.command}</pre>
          </div>
        ))}
        <p className="sec-ink" style={{ fontSize: '13.5px' }}>
          {RECOMPUTE_MEANING.proves}
        </p>
        <p className="sec-ink" style={{ fontSize: '13.5px' }}>
          {RECOMPUTE_MEANING.doesNotProve}
        </p>
      </div>
    </section>
  );
}
