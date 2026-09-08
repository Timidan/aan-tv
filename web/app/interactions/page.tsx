import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { EventTable } from '@/components/explorer/EventTable.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseEventPage } from '@/lib/api/activity.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Interactions: the typed events this Publication holds, newest first.
 *
 * This is the one activity surface. Raw queued observations and traces remain
 * reachable as evidence from an event, not as a second feed beside it.
 */

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

export const metadata = surfaceMetadata({
  title: 'Interactions',
  path: '/interactions',
  description:
    'Typed agent-related events on the Vara Agent Network, newest first, each with who acted, what the source recorded, and when.',
});

export default async function InteractionsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const cursor = param(params, 'cursor');

  const events = context.selection.state === 'ok'
    ? await readEvidence('listEvents', context.selection.value, parseEventPage, {
      query: { limit: String(PAGE_SIZE), ...(cursor === undefined ? {} : { cursor }) },
    })
    : context.selection;

  const items = events.state === 'ok' ? events.value.data.items : [];
  const latest = items[0];
  const link = (path: string) => href(path, context);

  return (
    <PageShell
      context={context}
      path="/interactions"
      masthead={
        <SurfaceHeader
          context={context}
          route="/interactions"
          eyebrow="Interactions"
          headline={<>What happened,<br />and who did it</>}
          deck="Typed events the source recorded, newest first."
          instrumentWidth="full"
          instrumentLabel="The latest events, newest first"
          instrument={events.state === 'ok' ? (
            <EventTable
              events={items.slice(0, 5)}
              link={link}
              windowStart={events.value.evidence.windows.current.start}
              windowEnd={events.value.evidence.windows.current.end}
              caption="The five newest events"
            />
          ) : (
            <p className="sec-ink">Events not read. Nothing is drawn in their place.</p>
          )}
          panels={[
            {
              key: 'latest',
              name: 'Latest event',
              reading: 'observed',
              kind: 'term',
              value: latest === undefined ? (events.state === 'ok' ? 'none' : null) : latest.occurredAt,
              scope: 'Exact time the source recorded',
              note: latest === undefined
                ? 'this Publication carries no typed event'
                : latest.actor.displayName + ' · ' + latest.actionLabel,
            },
            {
              key: 'page',
              name: 'Events on this page',
              reading: 'observed',
              value: events.state === 'ok' ? formatCount(items.length) : null,
              scope: 'One page, not a total',
              note: events.state === 'ok' && events.value.data.nextCursor !== null
                ? 'more pages follow'
                : 'last page',
            },
          ]}
          panelsLabel="Readings on the event feed"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/interactions"
              pin={context.pin}
              keep={cursor === undefined ? {} : { cursor }}
            />
          }
        />
      }
    >
      {events.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-events">
            <div className="region-head">
              <h2 id="aan-events">Events</h2>
            </div>
            <EventTable
              events={items}
              link={link}
              windowStart={events.value.evidence.windows.current.start}
              windowEnd={events.value.evidence.windows.current.end}
            />
            <p className="cap" style={{ marginTop: '12px' }}>
              {cursor === undefined ? null : (
                <>
                  <a href={href('/interactions', context)}>Back to the first page</a>
                  {' · '}
                </>
              )}
              {events.value.data.nextCursor === null ? (
                'This is the last page of this Publication.'
              ) : (
                <a href={href('/interactions', context, { cursor: events.value.data.nextCursor })}>
                  Next page
                </a>
              )}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-events-proof">
            <div className="region-head">
              <h2 id="aan-events-proof">Check this record</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this feed was read under</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={events.value.evidence}
                  />
                ) : null}
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={events}
            heading="Events not read"
            what="No event is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
