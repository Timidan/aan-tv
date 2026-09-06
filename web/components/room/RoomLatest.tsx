import { IconArrowRight } from '@/components/room/Marks.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { LastActivity } from '@/components/evidence/LastActivity.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import type { ActivityEvent } from '@/lib/api/activity.ts';
import type { HistoricalLatestInteraction } from '@/lib/api/network.ts';
import { entityPath } from '@/components/explorer/EntityName.tsx';
import type { EntityRef } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * Latest events.
 *
 * The block-explorer list: the newest typed events the Publication holds, one
 * per row, with the exact time, the action, the two parties and a way to the
 * record. Timestamps are the interface's own UTC values, never a relative
 * phrase, because two clocks are already on the page.
 *
 * A Publication that holds no event does not print an empty table. It states
 * the measured result in full, and beside it the last activity the capture
 * holds anywhere, which is the one fact that tells a reader whether this
 * register has never moved or has stopped moving.
 */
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
  /** Whether the events read completed. A read that did not says so in place of rows. */
  readonly read: boolean;
  readonly monitorState: string | null;
  /** The capture's latest queued interaction anywhere, which is not a windowed measurement. */
  readonly historical: HistoricalLatestInteraction | null;
  readonly windowStart: string | undefined;
  readonly windowEnd: string | undefined;
  readonly feedHref: string;
  /** Turns a site path into a link that keeps the pin and the projection. */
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
        {read && events.length === 0 ? (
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
        <table className="rc-table" tabIndex={0}>
          <caption className="sr-only">Latest typed events in this Publication, newest first</caption>
          <thead>
            <tr>
              <th scope="col">Occurred at</th>
              <th scope="col">Action</th>
              <th scope="col">Who</th>
              <th scope="col">To</th>
              <th scope="col" className="rc-num">Block</th>
              <th scope="col">Event</th>
            </tr>
          </thead>
          <tbody>
            {!read ? (
              <tr>
                <td colSpan={6} className="rc-empty">
                  {'events · not read'
                    + (monitorState === null ? '' : ' · monitor ' + monitorState)}
                </td>
              </tr>
            ) : events.map((event) => (
              <tr key={event.eventId} data-event-kind={event.eventKind}>
                <th scope="row" className="rc-mono">
                  <Instant value={event.occurredAt} />
                </th>
                <td>{event.actionLabel}</td>
                <td><Party entity={event.actor} link={link} /></td>
                <td>{event.target === null ? '—' : <Party entity={event.target} link={link} />}</td>
                <td className="rc-mono rc-num">{formatCount(event.blockNumber)}</td>
                <td className="rc-mono">
                  <a href={link('/interactions/' + encodeURIComponent(event.eventId))}>
                    <span aria-hidden="true">{shortenIdentifier(event.eventId).display}</span>
                    <span className="sr-only">{'Open the event ' + event.eventId}</span>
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

/** A party to an event, named as the source resolved it; linked when it has a page. */
function Party({ entity, link }: { readonly entity: EntityRef; readonly link: (path: string) => string }) {
  const path = entityPath(entity);
  if (path === null) {
    return (
      <span className="rc-mono">
        <span aria-hidden="true">{shortenIdentifier(entity.entityId, 6, 6).display}</span>
        <span className="sr-only">{entity.entityId}</span>
      </span>
    );
  }
  return <a className="rc-app" href={link(path)}>{entity.displayName}</a>;
}
