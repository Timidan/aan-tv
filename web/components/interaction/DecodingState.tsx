import { domId } from '@/lib/accessibility/ids.ts';
import type { Capability } from '@/lib/api/developer.ts';

/**
 * Whether a message payload was decoded, and what follows either way.
 *
 * Decoding is a capability, not a rendering choice. A payload can only be
 * decoded when the source exposes the bytes and a hash-verified interface
 * description is available for the program that received them. When either is
 * missing, the record is undecoded, and undecoded is a state with a reason, not
 * an empty field.
 *
 * Neither state changes what an Observation is. A decoded payload would say
 * what was sent; it would still not say what happened, because the source
 * exposes no outcome either way.
 */

export const UNDECODED_BOUNDARY =
  'An undecoded record is complete evidence that a message was queued. It is missing only the contents, and the contents were never captured, so nothing here is a partial or degraded version of something fuller.';

export function DecodingState({
  capabilities,
  headingId = domId('decoding'),
}: {
  readonly capabilities: readonly Capability[];
  readonly headingId?: string;
}) {
  const payload = capabilities.find((capability) => capability.key === 'interaction.payload');
  const decoded = payload?.state === 'available';

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Message contents</h2>
      </div>

      <div className="proof-block">
        <div className="idline">
          <span className={decoded ? 'tag tag-proof' : 'tag tag-unknown'}>
            {decoded ? 'Decoded' : 'Undecoded'}
          </span>
          {payload === undefined ? null : (
            <span className="cap dev-only">
              {payload.key + ' · ' + payload.state + ' · ' + payload.reasonCode}
            </span>
          )}
        </div>

        <p className="prose">
          {payload === undefined
            ? 'This Publication carries no capability entry for message payloads, so nothing is claimed about them either way.'
            : decoded
            ? 'The captured source exposed the message bytes for these records, and a hash-verified interface description was available to read them.'
            : 'The captured source did not expose the message bytes for these records, so nothing was decoded and no field stands in for the contents.'}
        </p>

        <p className="sec-ink prose" style={{ fontSize: '13.5px' }}>
          {UNDECODED_BOUNDARY}
        </p>
      </div>
    </section>
  );
}
