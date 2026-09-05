import { Identifier } from '@/components/evidence/Identifier.tsx';
import {
  MeasureGrid,
  MeasureTile,
  RatioTile,
  UnavailableMeasureTile,
} from '@/components/evidence/Measure.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import {
  countedAccounting,
  isTotalLens,
  metricLabel,
  signalLensLabel,
  signalsOfFamily,
  SIGNAL_FAMILY_TEXT,
  type Signal,
  type SignalFamily,
} from '@/lib/api/signals.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { homeOverviewEntries, homeOverviewSignals } from '@/lib/home/overview.ts';

/**
 * One signal family, rendered from the Publication and never combined with
 * another.
 *
 * Each family gets its own heading, its own sentence about what it measures,
 * and its own tiles. Nothing on this surface adds two families together or
 * arranges applications by any of them.
 *
 * The panel says two different true things depending on how it is asked. The
 * complete account is the default, because it is the only one that is true of
 * any signal array on its own:
 *
 *   - `complete` is the whole of what this Publication carries in this family.
 *     A Publication carries the same metric in the same window more than once,
 *     once for each lens it was measured through. The complete account comes
 *     first under its own name; every narrower lens is named after the set it
 *     counted, so two numbers with one metric can never read as the same figure
 *     printed twice. This is what `/coverage` renders.
 *   - `overview` is the fixed V1 selection in `lib/home/overview.ts`, and it
 *     says so. It is a subset, so it never describes itself as every signal in
 *     the family. Each panel states its own bound; the one way to the complete
 *     record belongs to the surface that composes these panels, and is stated
 *     there once rather than repeated by every family.
 *
 * The presentation changes which signals are named and what the panel claims
 * about them. It never changes a value, and neither does the audience: there is
 * no projection here that shows one reader a figure another reader is not
 * shown.
 */

type SignalFamilyPanelProps = {
  readonly family: SignalFamily;
  /** Every signal the Publication carries. The presentation decides what is shown. */
  readonly signals: readonly Signal[];
  /** How the window is named on this surface, such as `Current 14-day window`. */
  readonly scopeLabel: string;
  /** What this panel claims about the signals it names. See the note above. */
  readonly presentation?: 'complete' | 'overview';
  readonly headingId?: string;
};

const WINDOW_RANK: Readonly<Record<string, number>> = { current: 0, previous: 1 };

function lensKey(lens: Signal['lens']): string {
  return [lens.kind, lens.origin ?? '', lens.relation ?? '', lens.lifecycleStatus ?? ''].join('|');
}

/** Metric, then lens, then window with the current window first. Never by value. */
function orderTiles(signals: readonly Signal[]): readonly Signal[] {
  return [...signals].sort((left, right) =>
    left.metric.localeCompare(right.metric)
    || lensKey(left.lens).localeCompare(lensKey(right.lens))
    || (WINDOW_RANK[left.windowKind] ?? 2) - (WINDOW_RANK[right.windowKind] ?? 2)
    || left.windowKind.localeCompare(right.windowKind));
}

export function SignalFamilyPanel({
  family,
  signals,
  scopeLabel,
  presentation = 'complete',
  headingId = domId('signals', family),
}: SignalFamilyPanelProps) {
  const text = SIGNAL_FAMILY_TEXT[family];
  const overview = presentation === 'overview';
  const members = overview
    ? homeOverviewSignals(signals, family)
    : signalsOfFamily(signals, family);
  // The overview names complete-account lenses only, so it has no narrower set
  // to separate out. Splitting it would print an empty second grid and a
  // sentence about lenses this panel was never asked to show.
  // The complete panel lists tiles in one fixed order -- metric, then lens,
  // then window with the current one first -- so two loads of the same
  // Publication read the same, and neither the value nor the family's own
  // listing order decides where a tile stands. The overview keeps the order it
  // was declared in; that order is asserted elsewhere and is not touched here.
  const totals = overview
    ? members
    : orderTiles(members.filter((signal) => isTotalLens(signal.lens)));
  const narrower = overview ? [] : orderTiles(members.filter((signal) => !isTotalLens(signal.lens)));

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{text.label}</h2>
        <p className="sec-ink prose">{text.meaning}</p>
        {overview ? (
          <p className="sec-ink prose">
            {'This is the V1 overview. It names '}
            {formatCount(homeOverviewEntries(family).length)}
            {' signals of this family by metric, window and lens before any value is read, so '
              + 'the same ones are asked for on every Publication. It is not the whole family. '
              + 'A named signal this Publication does not carry is absent here rather than '
              + 'shown as a zero.'}
          </p>
        ) : null}
      </div>

      {members.length === 0 ? (
        <p className="sec-ink prose">
          {overview
            ? 'This Publication carries none of the signals the V1 overview names for this '
              + 'family. Nothing is shown in their place.'
            : 'This Publication carries no signal in this family. Nothing is shown in its place.'}
        </p>
      ) : null}

      {totals.length === 0 ? null : (
        <MeasureGrid>
          {totals.map((signal) => (
            <SignalTile key={signal.observationId} signal={signal} scopeLabel={scopeLabel} />
          ))}
        </MeasureGrid>
      )}

      {narrower.length === 0 ? null : (
        <>
          <p className="sec-ink prose" style={{ marginTop: '14px' }}>
            {'This family also carries ' + formatCount(narrower.length) + ' '}
            {narrower.length === 1 ? 'narrower lens' : 'narrower lenses'}
            {'. Each one counts a named part of the same window, so it is listed under the set '
              + 'it counted rather than under the metric alone. They are shown at developer '
              + 'density, and none of them is the total above.'}
          </p>
          <div className="dev-only">
            <MeasureGrid>
              {narrower.map((signal) => (
                <SignalTile key={signal.observationId} signal={signal} scopeLabel={scopeLabel} />
              ))}
            </MeasureGrid>
          </div>
        </>
      )}

      <div className="proof-block dev-only">
        <span className="cap">
          {overview
            ? 'The signals shown above, with their lens'
            : 'Every signal in this family, with its lens'}
        </span>
        <dl>
          {members.map((signal) => (
            <div className="kv" key={signal.observationId}>
              <dt>{signal.metric}</dt>
              <dd>
                {signalLensLabel(signal.lens) + ' · ' + signal.windowKind}
                <br />
                {signal.derivation.ruleName + ' · ' + signal.derivation.ruleVersion
                  + ' · universe ' + signal.derivation.universe}
                <br />
                <Identifier
                  value={signal.signalSha256}
                  label={signal.metric + ' signal hash'}
                  kind="proof"
                />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/**
 * The name a reader meets on the tile.
 *
 * A total keeps the plain metric name. A narrower lens carries the set it
 * counted, because the metric alone would name the same thing as the total.
 */
export function signalTileName(signal: Signal): string {
  const name = metricLabel(signal.metric);
  return isTotalLens(signal.lens) ? name : name + ' · ' + signalLensLabel(signal.lens);
}

/**
 * One signal, in whichever shape it was measured, always named with its lens.
 *
 * Exported so a surface that shows one family on its own renders the same tile
 * as the family panel, rather than asserting a state the record did not carry.
 */
export function SignalTile({
  signal,
  scopeLabel,
}: {
  readonly signal: Signal;
  readonly scopeLabel: string;
}) {
  const name = signalTileName(signal);
  const scope = signal.windowKind === 'snapshot'
    ? 'At the capture cutoff'
    : signal.windowKind === 'current_vs_previous'
    ? 'Current window against previous'
    : signal.windowKind === 'previous'
    ? 'Previous window'
    : scopeLabel;

  if (signal.measure.kind === 'unavailable') {
    return (
      <UnavailableMeasureTile
        name={name}
        scope={scope}
        reason={unavailableReason(signal)}
        reasonCode={signal.reasonCodes.join(', ')}
        series={signal.seriesId}
      />
    );
  }

  if (signal.measure.kind === 'count') {
    return (
      <MeasureTile
        name={name}
        value={signal.measure.value}
        scope={scope}
        note={exclusionNote(signal)}
        series={signal.seriesId}
      />
    );
  }

  if (signal.measure.kind === 'ratio') {
    return (
      <RatioTile
        name={name}
        numerator={signal.measure.numerator}
        denominator={signal.measure.denominator}
        scope={scope}
        note={exclusionNote(signal)}
        series={signal.seriesId}
      />
    );
  }

  return <ComparisonTile signal={signal} scope={scope} />;
}

function ComparisonTile({
  signal,
  scope,
}: {
  readonly signal: Signal;
  readonly scope: string;
}) {
  const measure = signal.measure;
  if (measure.kind !== 'comparison') return null;
  return (
    <li
      className="measure"
      id={'series-' + signal.seriesId}
      data-signal-series={signal.seriesId}
    >
      <span className="num">
        {formatCount(measure.current)}
        <span className="sec-ink" style={{ fontSize: '18px' }}>
          {' after ' + formatCount(measure.previous)}
        </span>
      </span>
      <span className="name">{signalTileName(signal)}</span>
      <span className="scope">{scope}</span>
      <span className="why">{comparisonSentence(measure)}</span>
      {measure.membershipChange === null ? null : (
        <span className="why dev-only">
          {'Membership: ' + formatCount(measure.membershipChange.entered) + ' entered, '
            + formatCount(measure.membershipChange.retained) + ' retained, '
            + formatCount(measure.membershipChange.exited) + ' exited.'}
        </span>
      )}
    </li>
  );
}

/**
 * Two counted windows and the difference between them.
 *
 * The sentence names both counts and stops. It does not say growth, decline,
 * trend or why: the Method compares two windows and has no basis for a cause.
 */
function comparisonSentence(
  measure: Extract<Signal['measure'], { kind: 'comparison' }>,
): string {
  const direction = measure.comparisonKind === 'increase'
    ? 'The current window holds more than the previous window.'
    : measure.comparisonKind === 'decrease'
    ? 'The current window holds fewer than the previous window.'
    : measure.comparisonKind === 'unchanged'
    ? 'Both windows hold the same count.'
    : measure.comparisonKind === 'both_zero'
    ? 'Both windows hold none. Each was measured, not withheld.'
    : 'The previous window held none, so there is no baseline to compare against.';
  return direction + ' It is not a trend, and it says nothing about why.';
}

/**
 * What a reason code licenses this surface to say.
 *
 * An unavailable signal states that this Publication holds no measurement for
 * that named signal, and stops there. Only a reason code that carries a
 * specific fact adds a sentence, because the record publishes a code and not a
 * cause, and a signal absent for one stated reason is not evidence about any
 * other.
 */
export const UNAVAILABLE_REASON_TEXT: Readonly<Record<string, string>> = {
  expression_source_not_in_capture_contract:
    'The capture contract does not cover this channel.',
  historical_registry_snapshot_not_captured:
    'No registry snapshot at the earlier cutoff.',
  paired_signal_unavailable:
    'The signal it is measured against has no measurement.',
  zero_registered_application_denominator:
    'The set it divides by held nothing, so the share has no value.',
  zero_participating_application_denominator:
    'The set it divides by held nothing, so the share has no value.',
};

export function unavailableReason(signal: Signal): string {
  const specific = signal.reasonCodes
    .map((code) => UNAVAILABLE_REASON_TEXT[code])
    .filter((sentence): sentence is string => sentence !== undefined);
  const named = 'No measurement for ' + metricLabel(signal.metric).toLowerCase()
    + '. That is not a zero.';
  const reasons = signal.reasonCodes.length === 0
    ? ' No reason code recorded.'
    : ' Reason: ' + signal.reasonCodes.join(', ') + '.';
  return named + reasons + (specific.length === 0 ? '' : ' ' + specific.join(' '));
}

function exclusionNote(signal: Signal): string | undefined {
  const counted = countedAccounting(signal);
  if (counted === null || counted.excludedCount <= 0) return undefined;
  return 'Counted ' + formatCount(counted.includedCount) + ' of '
    + formatCount(counted.candidateCount) + ' candidates. '
    + formatCount(counted.excludedCount) + ' were excluded by the stated rule.';
}
