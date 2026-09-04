import type { HistoricalLatestInteraction } from '@/lib/api/network.ts';

/**
 * The last activity the capture holds anywhere on the network.
 *
 * On a quiet network every windowed figure is zero, and a reader has no way to
 * tell a register that has never moved from one that stopped moving on a
 * particular day. The Publication carries that day. It is a projection over
 * captured records rather than a measurement inside either window, so it is
 * stated apart from every window-bounded reading, it is never counted, and it
 * never becomes a relative phrase.
 *
 * The boundary travels with the value because the value invites exactly the
 * inference it cannot support: it is the latest record the capture holds, not
 * a claim about the network's whole history.
 */
export const LAST_ACTIVITY_BOUNDARY =
  'The latest record the capture holds, outside both counted windows. '
  + 'It is not a measurement and is counted in nothing on this page.';

export function LastActivity({
  historical,
  headingId,
}: {
  readonly historical: HistoricalLatestInteraction | null;
  readonly headingId: string;
}) {
  return (
    <div className="last-activity" aria-labelledby={headingId}>
      <span className="cap" id={headingId}>Last activity anywhere on the network</span>
      {historical === null ? (
        <p className="mono">Snapshot not read.</p>
      ) : historical.state === 'available' ? (
        <>
          <p className="last-activity-value mono">
            <time dateTime={historical.observedAt}>{historical.observedAt}</time>
          </p>
          <p className="cap">{historical.scope + ' · ' + historical.basis}</p>
          <p className="sec-ink prose">{LAST_ACTIVITY_BOUNDARY}</p>
        </>
      ) : (
        <>
          <p className="last-activity-value mono">No measurement</p>
          <p className="cap">{'Recorded reason: ' + historical.reasonCode}</p>
          <p className="sec-ink prose">{LAST_ACTIVITY_BOUNDARY}</p>
        </>
      )}
    </div>
  );
}
