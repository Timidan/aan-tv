import { entityPath } from '@/components/explorer/EntityName.tsx';
import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';
import { RecordMark } from '@/components/interaction/RecordMark.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { ActivityEvent, EntityRef } from '@/lib/api/activity.ts';
import { readableInstant } from '@/lib/format/time.ts';

/**
 * One typed event, said as a picture before it is said as a table.
 *
 * The first thing a reader meets on an event is now the path the source
 * recorded — who acted, what the action was called, and who else the record
 * names — drawn as three marked stages, followed by the content the capture
 * actually holds. Before this the same screen carried the actor and the action
 * three times over, in the headline, in a repeated standfirst and again in a
 * field list, and the recorded content sat far below the fold behind two
 * paragraphs of methodology.
 *
 * Every stage is read off the record. The third stage is the target when the
 * source recorded one, otherwise the first participant the record names, and
 * the caption says which of those two it is. Nothing here says the message
 * arrived, that anyone acted on it, or that anything followed from it: the
 * source exposes none of that, and the limits the record carries are printed
 * under their own mark further down the page.
 *
 * The three stages are the whole short explanation, so they are what stands
 * above the fold. The original message is the technical source text behind it,
 * and it now sits inside a disclosure: a browser review found the full body set
 * open in the frame, which pushed the path itself off a 390px screen. The mark
 * over it says the capture holds that text and nothing more. It is not a
 * summary, because no summary of it is recorded and this page writes none.
 *
 * The middle stage now says when, not where. It carried the block number, which
 * is where the source keeps the row and means nothing to a reader who has not
 * been told what a block is, while the one fact they were asked for — the exact
 * time — sat in the rail below the fold. The block is unchanged as a rail
 * reading and in the field list, both of them under the frame.
 *
 * The marks are one short line each. They carried the full boundary wording and
 * a sentence of methodology, which at 390px was most of the opening screen and
 * left the path itself below it. The bound they used to print is stated under
 * the mark that carries it, on the section that says what the event cannot say.
 */

/** The other party, and how the record names it. */
function otherParty(event: ActivityEvent): {
  readonly entity: EntityRef;
  readonly caption: string;
} | null {
  if (event.target !== null) {
    return { entity: event.target, caption: 'is who the source recorded as the target.' };
  }
  const named = event.relatedEntities[0];
  if (named === undefined) return null;
  return { entity: named, caption: 'is named inside the recorded content.' };
}

export function EventStory({
  event,
  link,
  headingId = domId('event-story'),
}: {
  readonly event: ActivityEvent;
  /** Turns a site path into a link that keeps the pin and the projection. */
  readonly link: (path: string) => string;
  readonly headingId?: string;
}) {
  const other = otherParty(event);
  const actorHref = entityPath(event.actor);
  const otherHref = other === null ? null : entityPath(other.entity);

  const stages: readonly FlowStage[] = [
    {
      key: 'actor',
      label: event.actor.displayName,
      ...(actorHref === null ? {} : { href: link(actorHref) }),
      caption: 'is who the source recorded as acting.',
      icon: 'send',
    },
    {
      key: 'action',
      label: event.actionLabel,
      caption: 'is what the source called the action, at '
        + readableInstant(event.occurredAt) + '.',
      icon: 'record',
    },
    other === null
      ? {
        key: 'other',
        label: 'No other participant',
        caption: 'The record names nobody else.',
        icon: 'receive',
      }
      : {
        key: 'other',
        label: other.entity.displayName,
        ...(otherHref === null ? {} : { href: link(otherHref) }),
        caption: other.caption,
        icon: 'receive',
      },
  ];

  return (
    <div className="story">
      <RecordMark state="observed" note="Typed event recorded by the source." />

      <FlowDiagram
        stages={stages}
        caption="What the source recorded, in the order the record names it"
        headingId={headingId + '-flow'}
      />

      {event.details.content === null ? (
        <RecordMark
          state="not_recorded"
          note="Message contents not recorded; nothing is written in their place."
        />
      ) : (
        <RecordMark
          state="recorded"
          note="Original message recorded; meaning not decoded."
        >
          <details className="disclosure">
            <summary>Read original message</summary>
            <div className="disclosure-body">
              <blockquote className="recorded" cite={event.evidence.requestId}>
                {event.details.content}
              </blockquote>
            </div>
          </details>
        </RecordMark>
      )}
    </div>
  );
}
