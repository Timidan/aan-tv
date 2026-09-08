import { IconArrowRight } from '@/components/room/Marks.tsx';
import { EventTable } from '@/components/explorer/EventTable.tsx';
import { LastActivity } from '@/components/evidence/LastActivity.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import type { ActivityEvent } from '@/lib/api/activity.ts';
import type { HistoricalLatestInteraction } from '@/lib/api/network.ts';

/** The newest events, in the explorer's own table; a quiet Publication states the result and the last activity anywhere. */
export function RoomLatest({
  events,
  read,
  monitorState,
  historical,
  windowStart,
  windowEnd,
  feedHref,
  link,
}: {
  readonly events: readonly ActivityEvent[];
  readonly read: boolean;
  readonly monitorState: string | null;
  readonly historical: HistoricalLatestInteraction | null;
  readonly windowStart: string | undefined;
  readonly windowEnd: string | undefined;
  readonly feedHref: string;
  readonly link: (path: string) => string;
}) {
  return (
    <section className="rc-fold rc-latest" id="latest" aria-labelledby="rc-latest-heading">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-latest-heading">Latest events</h2>
          <a className="rc-btn" href={feedHref}>
            Every interaction
            <IconArrowRight />
          </a>
        </div>
        {!read ? (
          <p className="rc-empty">
            {'events · not read' + (monitorState === null ? '' : ' · monitor ' + monitorState)}
          </p>
        ) : events.length === 0 ? (
          <div className="rc-quiet-pair">
            <EmptyState
              heading="No event in this Publication"
              collection="typed events"
              {...(windowStart === undefined ? {} : { windowStart })}
              {...(windowEnd === undefined ? {} : { windowEnd })}
            />
            <LastActivity historical={historical} headingId="rc-last-activity" />
          </div>
        ) : (
          <EventTable events={events.slice(0, 5)} link={link} caption="Latest typed events in this Publication, newest first" />
        )}
      </div>
    </section>
  );
}
