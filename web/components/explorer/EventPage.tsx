import { notFound } from 'next/navigation';

import {
  EventDetails,
  EventEvidence,
  EventLimits,
  EventWhat,
  EventWho,
} from '@/components/explorer/EventDetail.tsx';
import { EventStory } from '@/components/explorer/EventStory.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseEvent } from '@/lib/api/activity.ts';
import { href, type resolvePageContext } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { readableInstant } from '@/lib/format/time.ts';

/** One typed event, at /interactions/<event_id>. */
/**
 * One typed event. The same address space as a Trace, because Interactions is
 * the one activity surface: an identifier's own prefix says which it is.
 */
export async function EventPage({
  id,
  context,
}: {
  readonly id: string;
  readonly context: Awaited<ReturnType<typeof resolvePageContext>>;
}) {
  const selection = context.selection;
  const result = selection.state === 'ok'
    ? await readEvidence('getEvent', selection.value, parseEvent, { pathParams: { eventId: id } })
    : selection;
  if (result.state === 'unavailable' && result.reason === 'not_found') notFound();
  const event = result.state === 'ok' ? result.value.data : null;
  const link = (path: string) => href(path, context);

  return (
    <PageShell
      evidence={result.state === 'ok' ? result.value.evidence : null}
      context={context}
      path={'/interactions/' + encodeURIComponent(id)}
      section="/interactions"
      masthead={
        <SurfaceHeader
          route="/interactions/[id]"
          eyebrow="Interactions · Event"
          headline={event === null
            ? <>One event</>
            : <>{event.actor.displayName}<br />{event.actionLabel.toLowerCase()}</>}
          {...(event === null
            ? { deck: 'What the Publication holds about this event.' }
            : {})}
          instrumentLabel="What the source recorded, and the content it holds"
          instrument={event === null ? (
            <p className="sec-ink">Event not read. Nothing is drawn in its place.</p>
          ) : (
            <EventStory event={event} link={link} />
          )}
          panels={[
            {
              name: 'Occurred at',
              reading: 'observed',
              kind: 'term',
              value: event === null ? null : readableInstant(event.occurredAt),
              scope: 'Exact time the source recorded',
              note: 'never a relative phrase',
            },
            {
              name: 'Block',
              reading: 'observed',
              value: event === null ? null : formatCount(event.blockNumber),
              scope: 'Where the source carries this record',
              note: 'read from the captured source row',
            },
          ]}
          panelsLabel="Readings on this event"
        />
      }
    >
      {result.state !== 'ok' ? (
        <div className="region">
          <EvidenceUnavailable result={result} heading="Event not read" what="Record not read." />
        </div>
      ) : (
        <>
          <EventWhat event={result.value.data} />
          <EventWho event={result.value.data} link={link} />
          <EventDetails event={result.value.data} />
          <EventLimits event={result.value.data} />
          <EventEvidence event={result.value.data} />
        </>
      )}

    </PageShell>
  );
}
