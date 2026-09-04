import { IconArrowRight } from '@/components/room/Marks.tsx';
import { LastActivity } from '@/components/evidence/LastActivity.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import type { HistoricalLatestInteraction } from '@/lib/api/network.ts';
import type { TapeEntry } from '@/lib/api/observation.ts';
import { actorHeading } from '@/lib/api/observation.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * Latest observations.
 *
 * The block-explorer list: the newest records the capture holds, one per row,
 * with the exact time, the block, the two participants and a way to the
 * record. Timestamps are the interface's own UTC values, never a relative
 * phrase, because two clocks are already on the page.
 *
 * A window that holds nothing does not print an empty table. It states the
 * measured result in full, and beside it the last activity the capture holds
 * anywhere, which is the one fact that tells a reader whether this register
 * has never moved or has stopped moving.
 */
export function RoomLatest({
  entries,
  read,
  monitorState,
  historical,
  windowStart,
  windowEnd,
  tapeHref,
  traceHref,
}: {
  readonly entries: readonly TapeEntry[];
  /** Whether the Tape read completed. A read that did not says so in place of rows. */
  readonly read: boolean;
  readonly monitorState: string | null;
  /** The capture's latest record anywhere, which is not a windowed measurement. */
  readonly historical: HistoricalLatestInteraction | null;
  readonly windowStart: string | undefined;
  readonly windowEnd: string | undefined;
  readonly tapeHref: string;
  readonly traceHref: (traceId: string) => string;
}) {
  return (
    <section className="rc-fold rc-latest" id="latest" aria-labelledby="rc-latest-heading">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-latest-heading">Latest observations</h2>
          <a className="rc-btn" href={tapeHref}>
            Open the Tape
            <IconArrowRight />
          </a>
        </div>
        {read && entries.length === 0 ? (
          <div className="rc-quiet-pair">
            <EmptyState
              heading="No observation in the current window"
              collection="queued-message observations"
              {...(windowStart === undefined ? {} : { windowStart })}
              {...(windowEnd === undefined ? {} : { windowEnd })}
            />
            <LastActivity historical={historical} headingId="rc-last-activity" />
          </div>
        ) : (
        <table className="rc-table" tabIndex={0}>
          <caption className="sr-only">Latest observations in the current window</caption>
          <thead>
            <tr>
              <th scope="col">Observed at</th>
              <th scope="col" className="rc-num">Block</th>
              <th scope="col">Caller</th>
              <th scope="col">Callee</th>
              <th scope="col">Record</th>
            </tr>
          </thead>
          <tbody>
            {!read ? (
              <tr>
                <td colSpan={5} className="rc-empty">
                  {'tape · not read'
                    + (monitorState === null ? '' : ' · monitor ' + monitorState)}
                </td>
              </tr>
            ) : entries.map((entry) => (
              <tr key={entry.traceId}>
                <th scope="row" className="rc-mono">
                  <time dateTime={entry.observation.event.observedAt}>
                    {entry.observation.event.observedAt}
                  </time>
                </th>
                <td className="rc-mono rc-num">{formatCount(entry.observation.event.blockNumber)}</td>
                <td>{actorHeading(entry.observation.caller)}</td>
                <td>{actorHeading(entry.observation.callee)}</td>
                <td className="rc-mono">
                  <a href={traceHref(entry.traceId)}>
                    <span aria-hidden="true">{shortenIdentifier(entry.traceId).display}</span>
                    <span className="sr-only">{'Trace ' + entry.traceId}</span>
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
      </div>
    </section>
  );
}
