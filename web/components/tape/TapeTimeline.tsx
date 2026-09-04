import { domId } from '@/lib/accessibility/ids.ts';
import type { TapeEntry } from '@/lib/api/observation.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { buildTimeline } from '@/lib/tape/timeline.ts';

/**
 * The Tape's instrument: this page of Observations laid out over its window.
 *
 * One column per equal span of the current window, drawn at length against the
 * largest column and against nothing else on the screen. The column is the
 * decoration; the figure under each one is the fact, and every column names
 * its own span and count for a reader who cannot see the shape.
 *
 * Quiet is drawn, not hidden. A window the capture measured as holding nothing
 * renders its full span with every column at zero and says so in words, because
 * a measured none is a result and an empty state would misreport it as an
 * absence of checking.
 */
export function TapeTimeline({
  entries,
  windowStart,
  windowEnd,
  headingId = domId('tape-timeline'),
}: {
  readonly entries: readonly TapeEntry[];
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly headingId?: string;
}) {
  const timeline = buildTimeline(entries, windowStart, windowEnd);

  if (timeline === null) {
    return (
      <p className="sec-ink">Window not read as a span. No timeline is drawn.</p>
    );
  }

  return (
    <figure className="timeline-figure">
      <figcaption className="cap" id={headingId}>
        This page of observations, across the current window
      </figcaption>

      <ol className="timeline" aria-labelledby={headingId}>
        {timeline.buckets.map((bucket) => (
          <li className="timeline-slot" key={bucket.key} data-quiet={bucket.count === 0}>
            <span
              className="timeline-bar"
              aria-hidden="true"
              style={{
                '--fill': timeline.peak === 0
                  ? '0%'
                  : String(Math.round((bucket.count / timeline.peak) * 1000) / 10) + '%',
              } as React.CSSProperties}
            />
            <span className="sr-only">
              {'From '}
              <time dateTime={bucket.startIso}>{bucket.startIso}</time>
              {' to '}
              <time dateTime={bucket.endIso}>{bucket.endIso}</time>
              {', ' + formatCount(bucket.count) + ' observations on this page.'}
            </span>
          </li>
        ))}
      </ol>

      <p className="cap timeline-axis">
        <time dateTime={windowStart}>{windowStart}</time>
        <span aria-hidden="true">→</span>
        <time dateTime={windowEnd}>{windowEnd}</time>
      </p>

      <p className="cap field-note">
        {formatCount(timeline.counted) + ' inside the window · '
          + formatCount(timeline.outsideWindow) + ' outside · '
          + formatCount(timeline.unreadableTime) + ' unreadable time · equal half-open spans, '
          + 'peak ' + formatCount(timeline.peak) + ' · one page, not a total'}
      </p>
    </figure>
  );
}
