import type { HomeMetric } from '@/lib/home/metrics.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { COMPARISON_TEXT, type Signal, type SignalMeasure } from '@/lib/api/signals.ts';

/**
 * Key metrics.
 *
 * The strip every analytics page opens with: label, figure, and the change
 * against the previous window. The figure is one series; the change is the
 * Publication's own comparison record for that series, never a subtraction
 * done here.
 *
 * Absence is said, never drawn as a dash. Three different facts reach these
 * tiles and each is written out: the Publication does not carry the series;
 * the series was carried with no measurement, and the recorded reason; and two
 * windows that both held none, which is a measurement and not a missing one.
 *
 * Each tile also states its own reading. Declared and observed figures share
 * the strip but are not the same kind of fact, and a single heading over both
 * would present them as one.
 *
 * Every label is a link to that series' own tile on Coverage, where its
 * derivation and its exclusions are printed. A figure with no route to how it
 * was counted is the thing this product exists not to publish.
 */
export function RoomMetrics({
  metrics,
  windowDays,
  seriesHref,
}: {
  readonly metrics: readonly HomeMetric[] | null;
  readonly windowDays: number | null;
  /**
   * The address of one series' tile on Coverage, where its derivation and its
   * exclusions are printed. A label links to its own, so no figure on this
   * page is a dead end.
   */
  readonly seriesHref: (seriesId: string) => string;
}) {
  const suffix = windowDays === null ? '' : ' (' + String(windowDays) + 'd)';
  const vs = windowDays === null ? 'vs previous window' : 'vs previous ' + String(windowDays) + 'd';
  return (
    <section className="rc-fold rc-metrics" id="metrics" aria-labelledby="rc-metrics-heading">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-metrics-heading">Key metrics</h2>
          <span className="rc-k">
            {windowDays === null ? 'window not read' : String(windowDays) + '-day windows · vs previous'}
          </span>
        </div>
        {metrics === null ? (
          <p className="rc-k">signals · not read</p>
        ) : (
          <ul className="rc-kpis">
            {metrics.map(({ entry, signal, change }) => (
              <li
                className="rc-kpi"
                key={entry.key}
                data-signal-series={signal?.seriesId}
                data-reading={entry.reading}
                data-state={signal?.state ?? 'absent'}
              >
                <span className="rc-kpi-r">{entry.reading}</span>
                <span className="rc-kpi-l">
                  {signal === null || signal === undefined ? (
                    entry.label + (entry.windowed ? suffix : '')
                  ) : (
                    <a href={seriesHref(signal.seriesId)}>
                      {entry.label + (entry.windowed ? suffix : '')}
                      <span className="sr-only">
                        {'. How this is counted, on the Coverage surface.'}
                      </span>
                    </a>
                  )}
                </span>
                <span className="rc-kpi-v">{figure(signal)}</span>
                <span className="rc-kpi-d" data-signal-series={change?.seriesId}>
                  {entry.change === null
                    ? (signal?.measure.kind === 'count' ? 'at capture cutoff' : ' ')
                    : (
                      <>
                        {delta(change, vs)}
                        {sentence(change) === null
                          ? null
                          : <span className="sr-only">{'. ' + sentence(change)}</span>}
                      </>
                    )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/**
 * The figure a tile prints.
 *
 * A series the Publication never carried and a series it carried with no
 * measurement are different facts, and neither is a zero.
 */
function figure(signal: Signal | null | undefined): string {
  if (signal === null || signal === undefined) return 'not carried';
  const measure = signal.measure;
  if (measure.kind === 'unavailable') return 'no measurement';
  if (measure.kind === 'count') return formatCount(measure.value);
  if (measure.kind === 'ratio') {
    return formatCount(measure.numerator) + ' / ' + formatCount(measure.denominator);
  }
  return formatCount(measure.current);
}

/**
 * The change a tile prints, from the comparison record rather than from the
 * number. Two windows that both held none are stated as such: a signed zero
 * reads as a movement of nothing, which is a different claim.
 */
function delta(signal: Signal | null | undefined, vs: string): string {
  if (signal === null || signal === undefined) return 'no comparison carried';
  const measure = signal.measure;
  if (measure.kind === 'unavailable') return reason(signal);
  if (measure.kind !== 'comparison') return 'no comparison carried';
  if (measure.comparisonKind === 'both_zero') return 'both windows none';
  return sign(measure) + ' ' + vs;
}

function sign(measure: Extract<SignalMeasure, { kind: 'comparison' }>): string {
  const mark = measure.absoluteDelta > 0 ? '+' : measure.absoluteDelta < 0 ? '−' : '±';
  return mark + formatCount(Math.abs(measure.absoluteDelta));
}

/** The recorded reason a comparison has no measurement, never a bare dash. */
function reason(signal: Signal): string {
  return signal.reasonCodes.length === 0
    ? 'no measurement · no reason code recorded'
    : 'no measurement · ' + signal.reasonCodes.join(', ');
}

/**
 * The Publication's own sentence for a comparison, spoken but not printed: the
 * tile has room for three words and the full sentence is what carries the
 * boundary.
 */
function sentence(signal: Signal | null | undefined): string | null {
  if (signal === null || signal === undefined) return null;
  return signal.measure.kind === 'comparison'
    ? COMPARISON_TEXT[signal.measure.comparisonKind]
    : null;
}
