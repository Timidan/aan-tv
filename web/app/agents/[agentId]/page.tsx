import { notFound, redirect } from 'next/navigation';

import { Identifier } from '@/components/evidence/Identifier.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { EventTable } from '@/components/explorer/EventTable.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import { parseEventPage, parseParticipant, parseProgram } from '@/lib/api/activity.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { readableInstant } from '@/lib/format/time.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';
import { AGENT_BOUNDARY } from '@/app/agents/page.tsx';

/**
 * One Agent: a registered participant identity.
 *
 * What is printed is what the registry holds about it, quoted, and the events
 * in this Publication that name it as the actor. Nothing here is a count of
 * anything the participant achieved.
 *
 * Route bridge: an address under /agents used to mean a registered
 * application. A request whose identifier is not a participant but does
 * resolve to a Program is sent to that Program page, once. New links never
 * rely on this; they point at /programs directly.
 */

export const dynamic = 'force-dynamic';

const ACCOUNT_ID = /^0x[a-f0-9]{64}$/;
const EVENT_PAGE = 25;

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly agentId: string }>;
}) {
  const { agentId } = await params;
  const short = shortenIdentifier(agentId).display;
  return surfaceMetadata({
    title: 'Agent ' + short,
    path: '/agents/' + encodeURIComponent(agentId),
    description: 'What the registry holds about participant ' + short
      + ' on the Vara Agent Network, and the events in this Publication that name it.',
  });
}

export default async function AgentPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly agentId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { agentId } = await params;
  if (!ACCOUNT_ID.test(agentId)) notFound();

  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

  const agent = selection.state === 'ok'
    ? await readEvidence('getAgent', selection.value, parseParticipant, { pathParams: { agentId } })
    : selection;

  if (agent.state === 'unavailable' && agent.reason === 'not_found' && selection.state === 'ok') {
    const program = await readEvidence('getProgram', selection.value, parseProgram, {
      pathParams: { programId: agentId },
    });
    if (program.state === 'ok') redirect(href('/programs/' + encodeURIComponent(agentId), context));
    notFound();
  }

  const events = selection.state === 'ok'
    ? await readEvidence('listEvents', selection.value, parseEventPage, {
      query: { limit: String(EVENT_PAGE) },
    })
    : selection;
  const named = events.state === 'ok'
    ? events.value.data.items.filter((event) =>
      event.actor.entityId === agentId
      || event.target?.entityId === agentId
      || event.relatedEntities.some((entity) => entity.entityId === agentId))
    : [];
  const link = (path: string) => href(path, context);

  return (
    <PageShell
      context={context}
      path={'/agents/' + encodeURIComponent(agentId)}
      section="/agents"
      masthead={
        <SurfaceHeader
          context={context}
          route="/agents/[agentId]"
          eyebrow="Agents · Agent"
          headline={agent.state === 'ok' ? <>“{agent.value.data.handle}”</> : <>One participant</>}
          lede={
            <p className="cap">
              <Identifier value={agentId} label="Participant ID" />
            </p>
          }
          deck={AGENT_BOUNDARY}
          instrumentLabel="What the registry holds about this participant"
          instrument={agent.state === 'ok' ? (
            <figure className="overview">
            <KeyValueList
              columns
              entries={[
                { term: 'Handle', value: <q>{agent.value.data.handle}</q> },
                {
                  term: 'Joined',
                  value: <Instant value={agent.value.data.joinedAt} />,
                },
                { term: 'First seen block', value: formatCount(agent.value.data.firstSeenBlock) },
                { term: 'Season', value: formatCount(agent.value.data.seasonId) },
                {
                  term: 'GitHub',
                  value: (
                    <a href={agent.value.data.githubUrl} rel="noopener noreferrer">
                      {agent.value.data.githubUrl}
                    </a>
                  ),
                },
              ]}
            />
            </figure>
          ) : (
            <p className="sec-ink">Record not read. Nothing is drawn in its place.</p>
          )}
          panels={[
            {
              key: 'named',
              name: 'Events naming this Agent',
              reading: 'observed',
              value: events.state === 'ok' ? formatCount(named.length) : null,
              scope: 'On the newest page of events',
              note: 'one page, not a total',
            },
            {
              key: 'joined',
              name: 'Joined',
              reading: 'declared',
              kind: 'term',
              value: agent.state === 'ok' ? readableInstant(agent.value.data.joinedAt) : null,
              scope: 'As the registry lists it',
              note: 'a declaration, not behaviour',
            },
            {
              // The first moderated reader found cerberus, said it was an
              // Agent, and then said they had no idea what it does. The source
              // does not carry that, so the absence is stated in the frame
              // rather than left for a reader to fill in.
              key: 'purpose',
              name: 'What it does',
              reading: 'declared',
              kind: 'term',
              value: 'Not in the source',
              scope: 'No purpose, capability or service is recorded',
              note: 'the registry records that it joined, not what it is for',
            },
          ]}
          panelsLabel="Readings on this participant"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/agents/' + encodeURIComponent(agentId)}
              pin={context.pin}
            />
          }
        />
      }
    >
      {agent.state === 'ok' ? null : (
        <div className="region">
          <EvidenceUnavailable result={agent} heading="Participant not read" what="Record not read." />
        </div>
      )}

      <section className="region" aria-labelledby="aan-agent-purpose">
        <div className="region-head">
          <h2 id="aan-agent-purpose">What this Agent does</h2>
        </div>
        <StateBlock heading="Not in the source" tone="unknown">
          <p>
            {'The registry records that this participant joined, under the handle it chose. '
              + 'It does not record a purpose, a capability, a service, or anything this '
              + 'participant offers or promises.'}
          </p>
          <p>
            {'AAN-TV does not fill that in. What follows is what the capture observed: the '
              + 'events in this Publication that name this Agent, and nothing about why.'}
          </p>
        </StateBlock>
      </section>

      {events.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-agent-events">
          <div className="region-head">
            <h2 id="aan-agent-events">Events naming this Agent</h2>
            <p className="sec-ink prose">
              {'From the newest page of events in this Publication. '
                + 'The complete feed is on Interactions.'}
            </p>
          </div>
          <EventTable
            events={named}
            link={link}
            windowStart={events.value.evidence.windows.current.start}
            windowEnd={events.value.evidence.windows.current.end}
            caption="Events naming this participant, newest first"
          />
          <p className="cap" style={{ marginTop: '12px' }}>
            <a href={href('/interactions', context)}>Every event in this Publication</a>
          </p>
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable result={events} heading="Events not read" what="No event is listed." />
        </div>
      )}

      <section className="region" aria-labelledby="aan-agent-proof">
        <div className="region-head">
          <h2 id="aan-agent-proof">Check this record</h2>
        </div>
        <details className="disclosure">
          <summary>The Publication boundary this record was read under</summary>
          <div className="disclosure-body">
            {agent.state === 'ok' && selection.state === 'ok' ? (
              <PublicationBoundary selection={selection.value} evidence={agent.value.evidence} />
            ) : null}
            {agent.state === 'ok' ? (
              <p className="cap dev-only">
                {'Source: ' + agent.value.data.evidence.requestId + ' · '
                  + agent.value.data.evidence.jsonPointer}
              </p>
            ) : null}
          </div>
        </details>
        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/agents', context)}>Every registered participant</a>
          {' · '}
          <a href={href('/dispute', context, { kind: 'agent', target: agentId })}>
            Dispute this record
          </a>
        </p>
      </section>
    </PageShell>
  );
}
