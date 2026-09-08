import { Identifier } from '@/components/evidence/Identifier.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseParticipantPage } from '@/lib/api/activity.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Agents: the registered participants of the network.
 *
 * An Agent is an operator identity the registry lists, not an application and
 * not a program. What is printed is what the registry holds about it: a
 * handle, when it joined, where it was first seen. Nothing here counts what
 * an Agent did; that is on Interactions, event by event.
 */

export const dynamic = 'force-dynamic';

const ROW_CAP = 40;

const PAGE_SIZE = 100;

/** What an Agent is. The one sentence a surface needs before it shows one. */
export const AGENT_IDENTITY = 'An Agent is a registered participant identity.';

export const AGENT_BOUNDARY =
  AGENT_IDENTITY + ' Registry presence is a declaration, not behaviour.';

export const metadata = surfaceMetadata({
  title: 'Agents',
  path: '/agents',
  description:
    'Registered participant identities on the Vara Agent Network, as the registry lists them: handle, joining date and first-seen block.',
});

export default async function AgentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const cursor = param(params, 'cursor');

  const agents = context.selection.state === 'ok'
    ? await readEvidence('listAgents', context.selection.value, parseParticipantPage, {
      query: { limit: String(PAGE_SIZE), ...(cursor === undefined ? {} : { cursor }) },
    })
    : context.selection;

  const items = agents.state === 'ok' ? agents.value.data.items : [];
  const showAll = param(params, 'all') === '1';
  const listed = showAll ? items : items.slice(0, ROW_CAP);

  return (
    <PageShell
      context={context}
      path="/agents"
      masthead={
        <SurfaceHeader
          context={context}
          route="/agents"
          eyebrow="Agents"
          headline={<>Every registered<br />participant</>}
          deck="Registered participants, as the registry lists them."
          instrumentWidth="full"
          instrumentLabel="The participants on this page, as the registry lists them"
          instrument={agents.state === 'ok' ? (
            <ul className="chips" aria-label="Participants on this page">
              {items.slice(0, 12).map((agent) => (
                <li className="chip" key={agent.participantId}>
                  <a href={href('/agents/' + encodeURIComponent(agent.participantId), context)}>
                    <q>{agent.handle}</q>
                  </a>
                </li>
              ))}
              {items.length > 12 ? <li className="chip"><span>{'+ ' + formatCount(items.length - 12)}</span></li> : null}
            </ul>
          ) : (
            <p className="sec-ink">Participants not read. Nothing is drawn in their place.</p>
          )}
          panels={[
            {
              key: 'page',
              name: 'Participants on this page',
              reading: 'declared',
              value: agents.state === 'ok' ? formatCount(items.length) : null,
              scope: 'Listed by the registry',
              note: agents.state === 'ok' && agents.value.data.nextCursor !== null
                ? 'more pages follow'
                : 'the complete list',
            },
          ]}
          panelsLabel="Readings on the participant register"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/agents"
              pin={context.pin}
              keep={cursor === undefined ? {} : { cursor }}
            />
          }
        />
      }
    >
      {agents.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-agents">
            <div className="region-head">
              <h2 id="aan-agents">Register</h2>
            </div>
            {items.length === 0 ? (
              <EmptyState heading="No participant in this Publication" collection="registered participants" />
            ) : (
              <table className="aan-table" tabIndex={0}>
                <caption className="sr-only">
                  {'Registered participants, in the order the registry lists them. ' + AGENT_BOUNDARY}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Agent</th>
                    <th scope="col">Joined</th>
                    <th scope="col" className="num">First seen block</th>
                    <th scope="col" className="num">Season</th>
                    <th scope="col">Participant ID</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((agent) => (
                    <tr key={agent.participantId}>
                      <th scope="row">
                        <a
                          className="app-link"
                          href={href('/agents/' + encodeURIComponent(agent.participantId), context)}
                        >
                          <q>{agent.handle}</q>
                        </a>
                      </th>
                      <td className="mono"><Instant value={agent.joinedAt} /></td>
                      <td className="num mono">{formatCount(agent.firstSeenBlock)}</td>
                      <td className="num mono">{formatCount(agent.seasonId)}</td>
                      <td className="mono">
                        <Identifier value={agent.participantId} label="Participant ID" head={6} tail={6} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {items.length > listed.length ? (
              <p className="cap" style={{ marginTop: '12px' }}>
                <a href={href('/agents', context, { all: '1' })}>{'Show all ' + formatCount(items.length)}</a>
              </p>
            ) : null}
            <p className="cap" style={{ marginTop: '12px' }}>
              {cursor === undefined ? null : (
                <>
                  <a href={href('/agents', context)}>Back to the first page</a>
                  {' · '}
                </>
              )}
              {agents.value.data.nextCursor === null ? (
                'This is the complete list in this Publication.'
              ) : (
                <a href={href('/agents', context, { cursor: agents.value.data.nextCursor })}>
                  Next page
                </a>
              )}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-agents-proof">
            <div className="region-head">
              <h2 id="aan-agents-proof">Check this record</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this register was read under</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={agents.value.evidence}
                  />
                ) : null}
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={agents}
            heading="Participants not read"
            what="No participant is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
