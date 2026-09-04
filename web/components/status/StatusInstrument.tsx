import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceClock, LiveMonitorClock } from '@/lib/api/model.ts';
import { describeDuration, monitorFreshness } from '@/lib/format/time.ts';

/**
 * Status's instrument: the two clocks drawn as two separate dials.
 *
 * The operational dial is the only one that moves. It draws the monitor's age
 * against the age this deployment treats as stale, which is the one whole a
 * freshness bar can honestly be drawn against, and it says both figures in
 * words beneath the shape.
 *
 * The evidence dial does not move and is deliberately drawn as a fixed mark
 * rather than a bar. Published evidence is immutable and does not decay, so a
 * shape that filled or emptied over time would state something false about it.
 * A monitor that has stopped reporting says nothing about a Publication, and
 * the two dials never share a track, a scale or a colour.
 */
export function StatusInstrument({
  evidence,
  monitor,
  monitorMaxAgeMs,
  now,
  headingId = domId('status-instrument'),
}: {
  readonly evidence: EvidenceClock | null;
  readonly monitor: LiveMonitorClock | null;
  readonly monitorMaxAgeMs: number;
  readonly now: Date;
}
  & { readonly headingId?: string }) {
  const freshness = monitor === null
    ? null
    : monitorFreshness(monitor.observedAt, now, monitorMaxAgeMs);
  const fill = freshness === null || freshness.state === 'unknown'
    ? null
    : Math.min(100, Math.round((freshness.ageMs / monitorMaxAgeMs) * 1000) / 10);

  return (
    <figure className="dial-figure" aria-labelledby={headingId}>
      <figcaption className="cap" id={headingId}>
        One clock moves, one clock does not
      </figcaption>

      <div className="dial" data-reading="operational" data-state={freshness?.state ?? 'unknown'}>
        <span className="cap dial-name">Live monitor</span>
        {fill === null ? (
          <span className="tag tag-unknown">Age not read</span>
        ) : (
          <span
            className="dial-track"
            aria-hidden="true"
            style={{ '--fill': String(fill) + '%' } as React.CSSProperties}
          />
        )}
        <span className="dial-why">
          {monitor === null
            ? 'not read'
            : freshness === null || freshness.state === 'unknown'
            ? 'time not readable'
            : 'checked ' + describeDuration(freshness.ageMs) + ' ago · stale after '
              + describeDuration(monitorMaxAgeMs)}
        </span>
      </div>

      <div className="dial" data-reading="declared">
        <span className="cap dial-name">Published evidence</span>
        <span className="dial-mark" aria-hidden="true" />
        <span className="dial-why">
          {evidence === null ? 'not read' : 'sealed at observation · does not move'}
        </span>
        {evidence === null ? null : (
          <span className="mono dial-value">
            <time dateTime={evidence.observedAt}>{evidence.observedAt}</time>
          </span>
        )}
      </div>
    </figure>
  );
}
