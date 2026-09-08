import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { ClockPair } from '@/components/status/ClockPair.tsx';
import type { Capability } from '@/lib/api/developer.ts';
import type { EvidenceClock, LiveMonitorClock } from '@/lib/api/model.ts';
import { findSignal, REGISTRY_SNAPSHOT_LENS, type Signal } from '@/lib/api/signals.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * The record behind the room.
 *
 * The arena states a few readings very large. This fold is where the same
 * Publication is stated as the record it was read from: the two clocks, the two
 * captured windows the readings are bounded by, how the registry's declarations
 * are distributed across declared owners, and what the capture could not see at
 * all.
 *
 * It is deliberately the quietest fold on the page and the last one. It is a
 * record, not an essay: every line is a label and a value read from the
 * Publication, and the one way to the complete record is beside the heading.
 * The sentences that say what each value is and is not live on the surfaces
 * that own them (Status, Coverage, Method), which the labels link to.
 *
 * Two components are reused here rather than restated: the clock pair and the
 * capability limitations are the same components every other surface uses, so
 * the landing page cannot drift into its own wording for either of them.
 */

/** The three registry-snapshot measures the concentration reading is made of. */
const CONCENTRATION_METRICS: readonly { readonly metric: string; readonly name: string }[] = [
  { metric: 'distinct_declared_owners', name: 'Distinct declared owners' },
  {
    metric: 'maximum_declared_owner_group_applications',
    name: 'Largest declared-owner group',
  },
  { metric: 'maximum_declared_owner_group_share', name: 'Share held by that group' },
];

export function RoomLedger({
  signals,
  capabilities,
  evidence,
  monitor,
  monitorMaxAgeMs,
  now,
  windowDays,
  windowStart,
  windowEnd,
  previousStart,
  previousEnd,
  coverageHref,
}: {
  /**
   * Every signal the selected Publication carries, or nothing when the coverage
   * document could not be read. A read that did not complete states itself in
   * the notices above; no figure here is filled in for it.
   */
  readonly signals: readonly Signal[] | null;
  readonly capabilities: readonly Capability[] | null;
  readonly evidence: EvidenceClock | null;
  readonly monitor: LiveMonitorClock | null;
  readonly monitorMaxAgeMs: number;
  readonly now: Date;
  /** Whole days in the current window, read from the Publication. */
  readonly windowDays: number | null;
  readonly windowStart: string | null;
  readonly windowEnd: string | null;
  readonly previousStart: string | null;
  readonly previousEnd: string | null;
  readonly coverageHref: string;
}) {
  return (
    <section className="rc-fold rc-ledger" id="ledger" aria-labelledby="rc-ledger-heading">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-ledger-heading">Data</h2>
          <a className="rc-btn" href={coverageHref}>Complete signal record</a>
        </div>

        <ClockPair
          evidence={evidence}
          monitor={monitor}
          monitorMaxAgeMs={monitorMaxAgeMs}
          now={now}
          headingId="rc-ledger-clocks"
          compact
        />

        <section className="region" aria-labelledby="rc-ledger-windows">
          <div className="region-head">
            <h2 id="rc-ledger-windows">Windows</h2>
          </div>
          <ul className="limits">
            <li>
              <span className="cap">
                {windowDays === null ? 'Current window' : 'Current ' + String(windowDays) + '-day window'}
              </span>
              {windowStart === null || windowEnd === null ? (
                <span>not read</span>
              ) : (
                <span className="cap">
                  <time dateTime={windowStart}>{windowStart}</time>
                  {' → '}
                  <time dateTime={windowEnd}>{windowEnd}</time>
                  {' (half-open)'}
                </span>
              )}
            </li>
            <li>
              <span className="cap">Current window against previous</span>
              {previousStart === null || previousEnd === null ? (
                <span>not read</span>
              ) : (
                <span className="cap">
                  <time dateTime={previousStart}>{previousStart}</time>
                  {' → '}
                  <time dateTime={previousEnd}>{previousEnd}</time>
                  {' (half-open)'}
                </span>
              )}
            </li>
          </ul>
        </section>

        {signals === null ? null : (
          <section className="region" aria-labelledby="rc-ledger-concentration">
            <div className="region-head">
              <h2 id="rc-ledger-concentration">Concentration of declared ownership</h2>
            </div>
            <ul className="limits">
              {CONCENTRATION_METRICS.map((entry) => (
                <ConcentrationLine
                  key={entry.metric}
                  name={entry.name}
                  signal={findSignal(signals, {
                    metric: entry.metric,
                    windowKind: 'snapshot',
                    lens: REGISTRY_SNAPSHOT_LENS,
                  })}
                />
              ))}
            </ul>
          </section>
        )}

        {capabilities === null ? null : (
          <details className="disclosure">
            <summary>
              {formatCount(capabilities.filter((c) => c.state !== 'available').length)
                + ' capabilities the source does not expose'}
            </summary>
            <div className="disclosure-body">
              <CapabilityLimitations
                capabilities={capabilities}
                headingId="rc-ledger-limits"
                compact
              />
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

/** One registry-snapshot measure, or the reason there is no figure for it. */
function ConcentrationLine({
  name,
  signal,
}: {
  readonly name: string;
  readonly signal: Signal | null;
}) {
  const measure = signal?.measure;
  return (
    <li data-signal-series={signal?.seriesId}>
      <span className="cap">{name}</span>
      <span>
        {measure === undefined
          ? 'not carried'
          : measure.kind === 'count'
            ? formatCount(measure.value)
            : measure.kind === 'ratio'
              ? formatCount(measure.numerator) + ' of ' + formatCount(measure.denominator)
              : 'no measurement'}
      </span>
      {signal === null ? null : (
        <span className="cap dev-only">
          {signal.state + ' · registry snapshot · ' + signal.derivation.ruleName}
        </span>
      )}
    </li>
  );
}
