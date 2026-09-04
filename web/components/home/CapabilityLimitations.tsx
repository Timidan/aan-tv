import { domId } from '@/lib/accessibility/ids.ts';
import type { Capability } from '@/lib/api/developer.ts';

/**
 * What this Publication cannot show, read from the capability contract rather
 * than written here.
 *
 * The capability contract is captured evidence: it records what the source was
 * probed for and what it reported. Every entry that is not available becomes a
 * limitation on this surface, with the contract's own reason code beside it, so
 * the list of limits cannot drift away from the list of probes.
 *
 * A limitation is never collapsed behind a control that can be left closed.
 *
 * `compact` drops the paragraph over the list. The limits themselves are never
 * dropped: what is removed is the explanation of where they come from, which
 * Coverage owns and the landing page links to.
 */

/** How each capability key reads in a sentence about what is missing. */
const CAPABILITY_SENTENCES: Readonly<Record<string, string>> = {
  'interaction.payload': 'Message contents are not captured, so nothing here describes what was sent.',
  'interaction.outcome': 'Execution results are not captured, so nothing here says whether anything completed.',
  'interaction.reply_reference': 'The source exposes no reply reference, so no exchange is reconstructed as a conversation.',
  'interaction.causality': 'The source exposes no link between messages, so nothing here claims one message led to another.',
  // The two sentences above are capability denials, reviewed in
  // lib/language/allowlist.ts. They name the thing they rule out because the
  // Method's limitation codes name it in the same words.
  'interaction.method': 'The called method name is not populated, so no message is described by what it invoked.',
  'interaction.value': 'Transferred value is not populated, so nothing here reports an amount.',
  'interaction.row_finality': 'The source does not let a row be checked for finality, so a record is reported as captured rather than as final.',
};

export function CapabilityLimitations({
  capabilities,
  headingId = domId('limits'),
  heading = 'What this Publication cannot show',
  compact = false,
}: {
  readonly capabilities: readonly Capability[];
  readonly headingId?: string;
  readonly heading?: string;
  /** Drop the paragraph over the list. The limits themselves always render. */
  readonly compact?: boolean;
}) {
  const limits = capabilities.filter((capability) => capability.state !== 'available');

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{heading}</h2>
        {compact ? null : (
          <p className="sec-ink prose">
            {'Each line is an entry in the captured capability contract that the source did not '
              + 'answer with a usable value. These are the limits of the evidence, not of the '
              + 'interface, and they are read from the same Publication as everything above.'}
          </p>
        )}
      </div>

      {limits.length === 0 ? (
        <p className="sec-ink prose">
          {compact
            ? 'Every entry in the captured capability contract is available for this Publication.'
            : 'Every entry in the captured capability contract is available for this Publication. '
              + 'The contract itself is listed on the Coverage surface.'}
        </p>
      ) : (
        <ul className="limits">
          {limits.map((capability) => (
            <li key={capability.key}>
              <span className="cap">{capability.key}</span>
              <span>
                {CAPABILITY_SENTENCES[capability.key]
                  ?? 'The captured source does not provide this, so nothing derived from it appears here.'}
              </span>
              <span className="cap dev-only">
                {capability.state + ' · ' + capability.reasonCode + ' · '
                  + String(capability.evidenceRefs.length) + ' evidence references'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
