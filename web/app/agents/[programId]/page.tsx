import { notFound } from 'next/navigation';

import {
  AgentDeclarations,
  AgentExpression,
  AgentObservations,
} from '@/components/agent/AgentDossier.tsx';
import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { parseAgentDossier } from '@/lib/api/network.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';

/**
 * One registered application's dossier.
 *
 * Declarations, expression, observations, coverage and corrections are five
 * separate sections. Nothing on this page combines them into a summary of the
 * application, because there is no supported way to do that and no honest
 * single thing to say.
 */

export const dynamic = 'force-dynamic';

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
      path="/network"
      masthead={
        <Masthead
          eyebrow="Agent dossier"
          headline={
            agent.state === 'ok'
              ? <><q>{agent.value.data.declaredHandle}</q></>
              : <>Registered application</>
          }
          deck={
            <>
              What this application declared about itself, what the capture observed inside two
              bounded windows, and what neither of those can show. A declared handle is the
              registrant&rsquo;s own wording, quoted.
            </>
          }
          strips={[
            {
              label: 'Source state and publication boundary',
              content: (
                <>
                  {context.monitor.state === 'ok'
                    ? (
                      <MonitorStateBadge
                        state={context.monitor.value.state}
                        reasonCodes={context.monitor.value.reasonCodes}
                      />
                    )
                    : <span className="tag tag-unknown">Monitor state not read</span>}
                  <span className="mono sec-ink">
                    <span className="cap">Program</span>
                    <Identifier value={programId} label="Program ID" />
                  </span>
                </>
              ),
            },
          ]}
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
      {agent.state === 'ok' && selection.state === 'ok' ? (
        <PublicationBoundary selection={selection.value} evidence={agent.value.evidence} />
      ) : null}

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
            />
          ) : null}
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={agent}
            heading="Dossier not read"
            what="Nothing about this application is shown, because its record could not be read from this Publication."
          />
        </div>
      )}

      {corrections.state === 'ok' ? (
        <CorrectionList
          corrections={related}
          heading="Corrections naming this application"
          emptySentence="No correction in this Publication names this application."
          publicationHref={(publicationId) =>
            href('/', { ...context, pin: publicationId })}
        />
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={corrections}
            heading="Corrections not read"
            what="The correction record could not be read, so this page does not claim there are none."
          />
        </div>
      )}

      <section className="region" aria-label="Related surfaces">
        <p className="cap">
          <a href={href('/tape', context)}>Open the Tape</a>
          {' · '}
          <a href={href('/network', context)}>Back to the complete network</a>
          {' · '}
          <a href={href('/coverage', context)}>What the capture covers</a>
        </p>
      </section>
    </PageShell>
  );
}
