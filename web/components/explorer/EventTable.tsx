import { EntityName } from '@/components/explorer/EntityName.tsx';
import { EventIcon } from '@/components/explorer/EventIcon.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import type { ActivityEvent } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * Typed events, one per row, newest first as the interface lists them.
 *
 * Who, what and when are the row. The action is the Publication's own label
 * for the event kind, printed as written; the time is the exact instant the
 * source recorded, never a relative phrase. Addresses, block numbers and
 * evidence stay one link away on the event's own page.
 */
export const EVENT_BOUNDARY =
  'An event is a typed action the source recorded. It is not a completed task, a transfer of value, a method call or a service answer unless a separate capability record proves that exact claim.';

export function EventTable({
  events,
  link,
  windowStart,
  windowEnd,
  caption = 'Typed events in this Publication, newest first',
}: {
  readonly events: readonly ActivityEvent[];
  /** Turns a site path into a link that keeps the pin and the projection. */
  readonly link: (path: string) => string;
  readonly windowStart?: string;
  readonly windowEnd?: string;
  readonly caption?: string;
}) {
  if (events.length === 0) {
    return (
      <EmptyState
        heading="No event in this Publication"
        collection="typed events"
        {...(windowStart === undefined ? {} : { windowStart })}
        {...(windowEnd === undefined ? {} : { windowEnd })}
      />
    );
  }
  return (
    <table className="aan-table" tabIndex={0}>
      <caption className="sr-only">{caption + '. ' + EVENT_BOUNDARY}</caption>
      <thead>
        <tr>
          <th scope="col">Occurred at</th>
          <th scope="col">Action</th>
          <th scope="col">Who</th>
          <th scope="col">To</th>
          <th scope="col" className="num">Block</th>
          <th scope="col">Event</th>
        </tr>
      </thead>
      <tbody>
        {events.map((event) => (
          <tr key={event.eventId} data-event-kind={event.eventKind}>
            <th scope="row" className="mono">
              <Instant value={event.occurredAt} />
            </th>
            <td>
              <span className="action-cell">
                <EventIcon kind={event.eventKind} />
                {event.actionLabel}
              </span>
            </td>
            <td><EntityName entity={event.actor} link={link} /></td>
            <td>
              {event.target === null
                ? <span className="sec-ink">—</span>
                : <EntityName entity={event.target} link={link} />}
            </td>
            <td className="num mono">{formatCount(event.blockNumber)}</td>
            <td className="mono">
              <a href={link('/interactions/' + encodeURIComponent(event.eventId))}>
                <span aria-hidden="true">{shortenIdentifier(event.eventId).display}</span>
                <span className="sr-only">{'Open the event ' + event.eventId}</span>
              </a>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
