import { Identifier } from '@/components/evidence/Identifier.tsx';
import { monitorStateMeaning } from '@/components/status/MonitorStateBadge.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceClock, LiveMonitorClock } from '@/lib/api/model.ts';
import { describeDuration, monitorFreshness, type MonitorFreshness } from '@/lib/format/time.ts';

/**
 * The two clocks, side by side and never merged.
 *
 * The evidence clock is sealed inside a Publication: it cannot move without
 * producing a different Publication. The Live Monitor clock moves on its own
 * schedule and changes no published evidence. Both carry their own name and
 * their own sentence, so a newer monitor time can never be read as newer
 * evidence.
 *
 * `compact` is the landing page's form. It keeps both names, both times, the
 * sentence that separates them and the developer references, and drops only
 * the paragraph under each clock. Status owns those paragraphs; the landing
 * page links to it rather than restating them. The separating sentence is not
 * one of them: it is the reason the pair is drawn as a pair at all.
 */

export const CLOCK_SEPARATION_SENTENCE =
  'These two times mean different things. A newer monitor time does not mean newer evidence.';

export function ClockPair({
  evidence,
  monitor,
  monitorMaxAgeMs,
  now,
  headingId = domId('clocks'),
  compact = false,
}: {
  readonly evidence: EvidenceClock | null;
  readonly monitor: LiveMonitorClock | null;
  readonly monitorMaxAgeMs: number;
  /** Reference instant for monitor age. Passed in so the render is testable. */
  readonly now: Date;
  readonly headingId?: string;
  /** Drop the paragraph under each clock. The Status surface keeps them. */
  readonly compact?: boolean;
}) {
  const freshness = monitor === null
    ? null
    : monitorFreshness(monitor.observedAt, now, monitorMaxAgeMs);

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Two separate clocks</h2>
        <p className="sec-ink prose">{CLOCK_SEPARATION_SENTENCE}</p>
      </div>

      <ul className="clocks">
        <li className="clock">
          <span className="cap">Evidence published through</span>
          {evidence === null ? (
            <span className="t sec-ink">Not read</span>
          ) : (
            <span className="t">
              <time dateTime={evidence.observedAt}>{evidence.observedAt}</time>
            </span>
          )}
          {compact ? null : (
            <span className="why">
              When the source was observed for this Publication. It is sealed inside the
              deterministic core, so it cannot move without producing a different Publication.
            </span>
          )}
          {evidence === null ? null : (
            <>
              <span className="cap dev-only">
                {'manifest.core.json · evidence.observed_at'}
              </span>
              <span className="cap dev-only">
                {'evidence.cutoff_block ' + String(evidence.cutoffBlock)}
              </span>
              <span className="cap dev-only">
                {'evidence.attempt_id '}
                <Identifier value={evidence.attemptId} label="Attempt" />
              </span>
            </>
          )}
        </li>

        <li className="clock">
          <span className="cap">Monitor checked at</span>
          {monitor === null ? (
            <span className="t sec-ink">Not read</span>
          ) : (
            <span className="t">
              <time dateTime={monitor.observedAt}>{monitor.observedAt}</time>
            </span>
          )}
          {compact ? null : (
            <span className="why">
              When the operational monitor last wrote its own status document. It moves on its own
              schedule and changes no published evidence.
            </span>
          )}
          {monitor === null
            ? null
            : <MonitorAge freshness={freshness} monitor={monitor} compact={compact} />}
        </li>
      </ul>
    </section>
  );
}

function MonitorAge({
  freshness,
  monitor,
  compact,
}: {
  readonly freshness: MonitorFreshness | null;
  readonly monitor: LiveMonitorClock;
  readonly compact: boolean;
}) {
  return (
    <>
      {freshness?.state === 'stale' ? (
        <span className="why">
          {compact
            ? 'The monitor has not written a status document for '
              + describeDuration(freshness.ageMs) + '. That describes the monitor only.'
            : 'The monitor has not written a status document for '
              + describeDuration(freshness.ageMs)
              + '. That describes the monitor only. Published evidence is immutable and does not '
              + 'become less true with age.'}
        </span>
      ) : null}
      {compact ? null : <span className="why">{monitorStateMeaning(monitor.state)}</span>}
      <span className="cap dev-only">
        {'operational status · state ' + monitor.state}
      </span>
      {monitor.reasonCodes.length > 0 ? (
        <span className="cap dev-only">{'reason_codes ' + monitor.reasonCodes.join(', ')}</span>
      ) : null}
      <span className="cap dev-only">
        {'projected: current_publication_id · publication_evidence_cutoff_block'}
      </span>
    </>
  );
}
