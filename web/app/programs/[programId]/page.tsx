import { notFound } from 'next/navigation';

import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { EventTable } from '@/components/explorer/EventTable.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import {
  ProgramDeclarations,
  ProgramExpression,
  ProgramObservations,
} from '@/components/program/ProgramDossier.tsx';
import { IDENTITY_TEXT, ProgramInstrument } from '@/components/program/ProgramInstrument.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { isRegisteredProgram, parseEventPage, parseProgram } from '@/lib/api/activity.ts';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { describeDuration, monitorFreshness, windowDays, windowLabel } from '@/lib/format/time.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * One Program.
 *
 * A registered program carries what its registrant declared and what the
 * capture observed inside two windows. An observed program the registry never
 * declared carries its identity and the events that name it, and says that no
 * window record exists for it rather than drawing zeros.
 */

export const dynamic = 'force-dynamic';

const PROGRAM_ID = /^0x[a-f0-9]{64}$/;
const EVENT_PAGE = 25;

/**
 * What the live monitor last reported about itself, in one line.
 *
 * The first moderated reader carried the monitor chip in the shell into the
 * counted window and read the two as one sentence. The reading is repeated here
 * on purpose, in its own marked column beside the two that belong to the
 * program, because the way to stop a reader merging three facts is to show
 * them as three, not to hide one of them.
 */
function monitorState(context: Awaited<ReturnType<typeof resolvePageContext>>): string | null {
  if (context.monitor.state !== 'ok') return null;
  const freshness = monitorFreshness(
    context.monitor.value.observedAt,
    context.now,
    context.monitorMaxAgeMs,
  );
  if (freshness.state === 'stale') {
    return 'Not reporting · last check ' + describeDuration(freshness.ageMs) + ' ago';
  }
  return context.monitor.value.state.split('_').join(' ');
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly programId: string }>;
}) {
  const { programId } = await params;
  const short = shortenIdentifier(programId).display;
  return surfaceMetadata({
    title: 'Program ' + short,
    path: '/programs/' + encodeURIComponent(programId),
    description: 'What the registrant declared and what the capture observed for program '
      + short + ' on the Vara Agent Network, inside the current and the previous captured window.',
  });
}

export default async function ProgramPage({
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

  const program = selection.state === 'ok'
    ? await readEvidence('getProgram', selection.value, parseProgram, { pathParams: { programId } })
    : selection;
  if (program.state === 'unavailable' && program.reason === 'not_found') notFound();

  const [coverage, corrections, events] = selection.state === 'ok'
    ? await Promise.all([
      readEvidence('getCoverage', selection.value, parseCoverage),
      readEvidence('listCorrections', selection.value, parseCorrectionPage),
      readEvidence('listEvents', selection.value, parseEventPage, {
        query: { limit: String(EVENT_PAGE) },
      }),
    ])
    : [selection, selection, selection];

  const record = program.state === 'ok' ? program.value.data : null;
  const registered = record !== null && isRegisteredProgram(record) ? record : null;
  const currentWindowLabel = program.state === 'ok'
    ? windowLabel(program.value.evidence.windows.current, 'current')
    : 'Current window';
  const related = corrections.state === 'ok'
    ? corrections.value.data.items.filter((correction) =>
      correction.evidenceRefs.some((ref) => ref.id === programId))
    : [];
  const named = events.state === 'ok'
    ? events.value.data.items.filter((event) =>
      event.actor.entityId === programId
      || event.target?.entityId === programId
      || event.relatedEntities.some((entity) => entity.entityId === programId))
    : [];
  const link = (path: string) => href(path, context);
  const monitorReading = monitorState(context);

  return (
    <PageShell
      context={context}
      path={'/programs/' + encodeURIComponent(programId)}
      section="/programs"
      masthead={
        <SurfaceHeader
          context={context}
          route="/programs/[programId]"
          eyebrow="Programs · Program"
          headline={record === null ? <>One program</> : <>“{record.displayName}”</>}
          lede={
            <p className="cap">
              <Identifier value={programId} label="Program ID" />
            </p>
          }
          deck={record === null
            ? 'What the Publication holds about this program.'
            : IDENTITY_TEXT[record.identityState]}
          instrumentLabel="Identity, declared fields and the observed record"
          instrument={(
            <ProgramInstrument
              program={record}
              windowDays={program.state === 'ok'
                ? windowDays(program.value.evidence.windows.current)
                : null}
              monitor={monitorReading}
            />
          )}
          panels={[
            {
              key: 'observations-previous',
              name: 'Observations, previous window',
              reading: 'observed',
              value: registered === null
                ? (record === null ? null : 'not applicable')
                : formatCount(registered.activity.previous.incidentObservations),
              kind: registered === null ? 'term' : 'figure',
              scope: 'Previous ' + currentWindowLabel.toLowerCase().replace('current ', ''),
              note: registered === null
                ? 'no window record for an unregistered program'
                : 'current window in the frame above',
            },
            {
              key: 'events',
              name: 'Events naming this program',
              reading: 'observed',
              value: events.state === 'ok' ? formatCount(named.length) : null,
              scope: 'On the newest page of events',
              note: 'one page, not a total',
            },
          ]}
          panelsLabel="Readings on this program"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/programs/' + encodeURIComponent(programId)}
              pin={context.pin}
            />
          }
        />
      }
    >
      {program.state !== 'ok' ? (
        <div className="region">
          <EvidenceUnavailable result={program} heading="Program not read" what="Record not read." />
        </div>
      ) : (
        <>
          <ProgramDeclarations program={program.value.data} />
          {registered !== null && program.state === 'ok' ? (
            <ProgramObservations program={registered} windows={program.value.evidence.windows} />
          ) : null}
          {events.state === 'ok' ? (
            <section className="region" aria-labelledby="aan-program-events">
              <div className="region-head">
                <h2 id="aan-program-events">Events naming this program</h2>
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
                caption="Events naming this program, newest first"
              />
            </section>
          ) : null}
          {coverage.state === 'ok' && registered !== null
            ? (
              <details className="disclosure">
                <summary>Expression channels, and why none is measured</summary>
                <div className="disclosure-body">
                  <ProgramExpression signals={coverage.value.data.signals} />
                </div>
              </details>
            )
            : null}
          {coverage.state === 'ok' ? (
            <details className="disclosure">
              <summary>What this page cannot show</summary>
              <div className="disclosure-body">
            <CapabilityLimitations
              capabilities={coverage.value.data.capabilities}
              heading="What this page cannot show"
              compact
            />
              </div>
            </details>
          ) : null}
        </>
      )}

      {corrections.state === 'ok' ? (
        <CorrectionList
          corrections={related}
          heading="Corrections naming this program"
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

      <section className="region" aria-labelledby="aan-program-proof">
        <div className="region-head">
          <h2 id="aan-program-proof">Check this record</h2>
        </div>
        <details className="disclosure">
          <summary>The Publication boundary this page was read under</summary>
          <div className="disclosure-body">
            {program.state === 'ok' && selection.state === 'ok' ? (
              <PublicationBoundary selection={selection.value} evidence={program.value.evidence} />
            ) : null}
          </div>
        </details>
        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/interactions', context)}>Every interaction</a>
          {' · '}
          <a href={href('/programs', context)}>Back to the register</a>
          {' · '}
          <a href={href('/coverage', context)}>What the capture covers</a>
          {' · '}
          <a href={href('/dispute', context, { kind: 'agent', target: programId })}>
            Dispute this record
          </a>
        </p>
      </section>
    </PageShell>
  );
}
