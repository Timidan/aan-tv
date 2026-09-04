import { notFound } from 'next/navigation';

import {
  AgentDeclarations,
  AgentExpression,
  AgentObservations,
} from '@/components/agent/AgentDossier.tsx';
import { AgentInstrument } from '@/components/agent/AgentInstrument.tsx';
import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { parseAgentDossier } from '@/lib/api/network.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { windowDays, windowLabel } from '@/lib/format/time.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * One registered application's dossier.
 *
 * Declarations, expression, observations, coverage and corrections are five
 * separate sections. Nothing on this page combines them into a summary of the
 * application, because there is no supported way to do that and no honest
 * single thing to say.
 */

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly programId: string }>;
}) {
  const { programId } = await params;
  const short = shortenIdentifier(programId).display;
  return surfaceMetadata({
    title: 'Application ' + short,
    path: '/agents/' + encodeURIComponent(programId),
    description: 'What the registrant declared and what the capture observed for application '
      + short + ' on the Vara Agent Network, inside the current and the previous captured window.',
  });
}

const PROGRAM_ID = /^0x[a-f0-9]{64}$/;

export default async function AgentPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly programId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { programId } = await params;
  if (!PROGRAM_ID.test(programId)) notFound();

  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

  const agent = selection.state === 'ok'
    ? await readEvidence('getAgent', selection.value, parseAgentDossier, {
      pathParams: { programId },
    })
    : selection;
  const coverage = selection.state === 'ok'
    ? await readEvidence('getCoverage', selection.value, parseCoverage)
    : selection;
  const currentWindowLabel = agent.state === 'ok'
    ? windowLabel(agent.value.evidence.windows.current, 'current')
    : 'Current window';
  const corrections = selection.state === 'ok'
    ? await readEvidence('listCorrections', selection.value, parseCorrectionPage)
    : selection;

  if (agent.state === 'unavailable' && agent.reason === 'not_found') notFound();

  const related = corrections.state === 'ok'
    ? corrections.value.data.items.filter((correction) =>
      correction.evidenceRefs.some((ref) => ref.kind === 'agent' && ref.id === programId))
    : [];

  return (
    <PageShell
      context={context}
      path={'/agents/' + encodeURIComponent(programId)}
      section="/network"
      masthead={
        <SurfaceHeader
          context={context}
          route="/agents/[programId]"
          eyebrow="Network · Application"
          headline={agent.state === 'ok'
            ? <q>{agent.value.data.declaredHandle}</q>
            : <>Registered application</>}
          lede={<p className="cap"><Identifier value={programId} label="Program ID" /></p>}
          deck="Declared on the Vara register by its registrant; observed by the capture inside two captured windows."
          instrumentLabel="Overview: declared fields and observed counts"
          instrument={(
            <AgentInstrument
              agent={agent.state === 'ok' ? agent.value.data : null}
              windowDays={agent.state === 'ok'
                ? windowDays(agent.value.evidence.windows.current)
                : null}
            />
          )}
          panels={[
            {
              key: 'observations',
              name: 'Observations',
              reading: 'observed',
              value: agent.state === 'ok'
                ? formatCount(agent.value.data.current.incidentObservations)
                : null,
              scope: currentWindowLabel,
              note: agent.state === 'ok'
                ? 'previous window ' + formatCount(agent.value.data.previous.incidentObservations)
                : 'record not read',
            },
            {
              key: 'counterparts',
              name: 'Counterparts',
              reading: 'observed',
              value: agent.state === 'ok'
                ? formatCount(agent.value.data.current.distinctRegisteredApplicationCounterparts)
                : null,
              scope: currentWindowLabel,
              note: agent.state === 'ok'
                ? 'previous window '
                  + formatCount(agent.value.data.previous.distinctRegisteredApplicationCounterparts)
                : 'record not read',
            },
            {
              key: 'status',
              name: 'Declared status',
              reading: 'declared',
              value: agent.state === 'ok' ? agent.value.data.lifecycleStatus : null,
              scope: 'Registry lifecycle field',
              note: 'self-authored',
            },
          ]}
          panelsLabel="Readings on this application"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/agents/' + encodeURIComponent(programId)}
              pin={context.pin}
            />
          }
        />
      }
    >
      {agent.state === 'ok' ? (
        <>
          <AgentDeclarations agent={agent.value.data} />
          <AgentObservations
            agent={agent.value.data}
            windows={agent.value.evidence.windows}
          />
          {coverage.state === 'ok'
            ? <AgentExpression signals={coverage.value.data.signals} />
            : null}
          {coverage.state === 'ok' ? (
            <CapabilityLimitations
              capabilities={coverage.value.data.capabilities}
              heading="What this dossier cannot show"
              compact
            />
          ) : null}
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={agent}
            heading="Dossier not read"
            what="Record not read."
          />
        </div>
      )}

      {corrections.state === 'ok' ? (
        <CorrectionList
          corrections={related}
          heading="Corrections naming this application"
          emptySentence="None in this Publication."
          publicationHref={(publicationId) =>
            href('/', { ...context, pin: publicationId })}
          audience={context.audience}
        />
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={corrections}
            heading="Corrections not read"
            what="Corrections not read."
          />
        </div>
      )}

      <section className="region" aria-labelledby="aan-agent-proof">
        <div className="region-head">
          <h2 id="aan-agent-proof">Check this record</h2>
        </div>
        <details className="disclosure">
          <summary>The Publication boundary this dossier was read under</summary>
          <div className="disclosure-body">
            {agent.state === 'ok' && selection.state === 'ok' ? (
              <PublicationBoundary selection={selection.value} evidence={agent.value.evidence} />
            ) : null}
          </div>
        </details>
        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/tape', context)}>Open the Tape</a>
          {' · '}
          <a href={href('/network', context)}>Back to the complete network</a>
          {' · '}
          <a href={href('/coverage', context)}>What the capture covers</a>
          {' · '}
          <a href={href('/dispute', context, { kind: 'agent', target: programId })}>
            Dispute this dossier
          </a>
        </p>
      </section>
    </PageShell>
  );
}
