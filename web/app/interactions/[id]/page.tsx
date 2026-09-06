import { notFound } from 'next/navigation';

import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { ExplanationPanel } from '@/components/explanation/ExplanationPanel.tsx';
import { TraceDiagram } from '@/components/graph/TraceDiagram.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { DecodingState } from '@/components/interaction/DecodingState.tsx';
import {
  QueuedMessageBound,
  QueuedMessageFlow,
  queuedMessageShape,
  type ResolvedActor,
} from '@/components/interaction/QueuedMessageFlow.tsx';
import { StructureIndex } from '@/components/interaction/StructureIndex.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EventStory } from '@/components/explorer/EventStory.tsx';
import {
  EventDetails,
  EventEvidence,
  EventLimits,
  EventWhat,
  EventWho,
} from '@/components/explorer/EventDetail.tsx';
import { isEventId, parseEvent, parseParticipant, parseProgram } from '@/lib/api/activity.ts';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import type { PublicationSelection } from '@/lib/api/model.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import type { ReadResult } from '@/lib/api/result.ts';
import type { TraceGraph } from '@/lib/explanation/model.ts';
import { parseTraceResponseData } from '@/lib/explanation/parse.ts';
import { TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { readableInstant } from '@/lib/format/time.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * One interaction, in five layers.
 *
 *   structure   what shapes the explainer found, each linked to its sentence;
 *   account     the concise, timeline, graph and technical sections, projected
 *               for the reader's audience, every sentence carrying its evidence;
 *   diagram     a static picture, with the complete table beside it;
 *   limits      what this object and this Publication cannot show;
 *   provenance  the identifiers, digests and Method version behind all of it.
 *
 * A Trace and a Context Cluster are different objects and are read through
 * different routes. The identifier says which: `trace_` is built from
 * relationships the source rows name, and `cluster_` is a group formed by a
 * published proximity rule. Proximity under a rule is not a verified
 * relationship and is not causality, and the page says so wherever a cluster
 * appears.
 *
 * The page stays complete when payload, lineage and outcome capabilities are
 * absent: those are named as limits rather than left blank.
 */

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly id: string }>;
}) {
  const { id } = await params;
  const short = shortenIdentifier(id).display;
  if (isEventId(id)) {
    return surfaceMetadata({
      title: 'Event ' + short,
      path: '/interactions/' + encodeURIComponent(id),
      description: 'One typed event on the Vara Agent Network, ' + short
        + ': who acted, what the source recorded, when, and what the record cannot say.',
    });
  }
  const traceId = id;
  return surfaceMetadata({
    title: 'Record ' + short,
    path: '/interactions/' + encodeURIComponent(traceId),
    description: 'One observed record on the Vara Agent Network, ' + short
      + ', with its capability limits and the Publication it belongs to.',
  });
}

const TRACE_ID = /^trace_[a-f0-9]{64}$/;
const CLUSTER_ID = /^cluster_[a-f0-9]{64}$/;

/**
 * Name a Trace's participants from this same Publication, by exact address.
 *
 * A Trace node carries an address and the identity state the trace artifact
 * recorded for it. That state is not the whole Publication: the artifact marks
 * a participant `unknown` while the participant registry in the very same
 * Publication holds a handle at the identical address. Leaving the reader with
 * "Unresolved participant" in that case withholds a fact the Publication
 * already proves.
 *
 * The match is an exact address lookup through the pinned endpoints, so it
 * invents nothing: an address either has a record in this Publication or it
 * does not, and one that does not keeps the artifact's own label. Participant
 * first, then program, because a Trace node is an address and the two
 * registries key on the same address space.
 */
async function resolveActors(
  trace: TraceGraph | null,
  selection: ReadResult<PublicationSelection>,
  context: Awaited<ReturnType<typeof resolvePageContext>>,
): Promise<ReadonlyMap<string, ResolvedActor>> {
  const resolved = new Map<string, ResolvedActor>();
  if (trace === null || selection.state !== 'ok') return resolved;
  for (const node of trace.nodes) {
    if (node.nodeKind !== 'actor' || resolved.has(node.address)) continue;
    const agent = await readEvidence('getAgent', selection.value, parseParticipant, {
      pathParams: { agentId: node.address },
    });
    if (agent.state === 'ok') {
      resolved.set(node.address, {
        label: agent.value.data.handle,
        href: href('/agents/' + encodeURIComponent(node.address), context),
        registry: 'participant registry of this Publication',
      });
      continue;
    }
    const program = await readEvidence('getProgram', selection.value, parseProgram, {
      pathParams: { programId: node.address },
    });
    if (program.state === 'ok') {
      resolved.set(node.address, {
        label: program.value.data.displayName,
        href: href('/programs/' + encodeURIComponent(node.address), context),
        registry: program.value.data.resolutionBasis === 'application_registry'
          ? 'application registry of this Publication'
          : 'program record of this Publication',
      });
    }
  }
  return resolved;
}

export default async function InteractionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const isEvent = isEventId(id);
  const isCluster = CLUSTER_ID.test(id);
  if (!isEvent && !isCluster && !TRACE_ID.test(id)) notFound();

  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

  if (isEvent) return EventPage({ id, context });

  const traceId = id;

  const result = selection.state === 'ok'
    ? await readEvidence(
      isCluster ? 'getContextCluster' : 'getTrace',
      selection.value,
      parseTraceResponseData,
      { pathParams: isCluster ? { clusterId: traceId } : { traceId } },
    )
    : selection;
  const coverage = selection.state === 'ok'
    ? await readEvidence('getCoverage', selection.value, parseCoverage)
    : selection;

  if (result.state === 'unavailable' && result.reason === 'not_found') notFound();

  const trace = result.state === 'ok' ? result.value.data.trace : null;
  const explanation = result.state === 'ok' ? result.value.data.explanation : null;
  const kindText = trace === null ? null : TRACE_KIND_TEXT[trace.kind];
  const resolved = await resolveActors(trace, selection, context);
  // A path is drawn only for the one shape it describes; anything else keeps
  // the static diagram it always had.
  const hasPath = trace !== null && queuedMessageShape(trace) !== null;

  return (
    <PageShell
      context={context}
      path={'/interactions/' + encodeURIComponent(traceId)}
      section="/interactions"
      masthead={
        <SurfaceHeader
          context={context}
          route="/interactions/[id]"
          eyebrow={isCluster ? 'Context cluster' : 'Interaction'}
          headline={kindText === null ? <>One observed object</> : <>{kindText.label}</>}
          instrumentLabel="The path this object holds"
          instrument={trace === null ? (
            <p className="sec-ink">
              {'This object could not be read from this Publication, so nothing is drawn. '
                + 'Nothing is drawn in its place either.'}
            </p>
          ) : (hasPath
            ? <QueuedMessageFlow graph={trace} resolved={resolved} />
            : <TraceDiagram graph={trace} detail={false} />)}
          panels={[
            {
              key: 'observations',
              name: 'Records in this object',
              reading: 'observed',
              value: trace === null ? null : String(trace.observationCount),
              scope: 'Queued-message records the capture exposed',
              note: trace === null
                ? 'The object could not be read, so no count is stated.'
                : (isCluster
                  ? 'Grouped by a published proximity rule, which is not causality.'
                  : 'Built only from relationships the source rows name.'),
            },
            {
              key: 'window',
              name: 'Window',
              reading: 'observed',
              kind: 'term',
              value: trace === null
                ? null
                : (trace.windowKind === 'current' ? 'Current window' : 'Previous window'),
              scope: 'Which captured window holds this object',
              note: 'half-open',
            },
          ]}
          panelsLabel="Readings on this object"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/interactions/' + encodeURIComponent(traceId)}
              pin={context.pin}
            />
          }
        />
      }
    >
      {result.state === 'ok' ? null : (
        <div className="region">
          <EvidenceUnavailable
            result={result}
            heading="Interaction not read"
            what="Nothing about this object is shown, because it could not be read from this Publication."
          />
        </div>
      )}

      {hasPath ? <QueuedMessageBound /> : null}

      {trace === null ? null : (
        <section className="region" aria-labelledby="aan-object-relationships">
          <div className="region-head">
            <h2 id="aan-object-relationships">Every relationship in this object</h2>
          </div>
          <details className="disclosure">
            <summary>The same object as a diagram and a table</summary>
            <div className="disclosure-body">
              <TraceDiagram graph={trace} />
            </div>
          </details>
        </section>
      )}

      {explanation === null ? null : <StructureIndex explanation={explanation} />}

      {explanation === null ? (
        result.state === 'ok' ? (
          <section className="region" aria-label="Account">
            <p className="sec-ink prose">
              {'This Publication carries no explanation for this object. The relationships below '
                + 'are shown as the Publication recorded them, with no account written around '
                + 'them.'}
            </p>
          </section>
        ) : null
      ) : (
        <ExplanationPanel
          explanation={explanation}
          audience={context.audience}
          evidenceHref={(target) => {
            if (target.kind === 'agent') {
              return href('/agents/' + encodeURIComponent(target.id), context);
            }
            if (target.kind === 'trace') {
              return href('/interactions/' + encodeURIComponent(target.id), context);
            }
            if (target.kind === 'observation') return href('/interactions', context);
            return null;
          }}
        />
      )}

      {coverage.state === 'ok' ? (
        <>
          <DecodingState capabilities={coverage.value.data.capabilities} />
          <CapabilityLimitations
            capabilities={coverage.value.data.capabilities}
            heading="What this account cannot show"
          />
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={coverage}
            heading="Capability contract not read"
            what="The list of things the source does not expose could not be read, so this page does not claim the account is complete."
          />
        </div>
      )}

      {trace === null || result.state !== 'ok' ? null : (
        <section className="region" aria-labelledby="aan-object-provenance">
          <div className="region-head">
            <h2 id="aan-object-provenance">Check this object</h2>
          </div>
          {selection.state === 'ok' ? (
            <PublicationBoundary selection={selection.value} evidence={result.value.evidence} />
          ) : null}
          <dl className="kv-columns dev-only">
            <div className="kv">
              <dt>Object ID</dt>
              <dd><Identifier value={trace.traceId} label="Object identifier" /></dd>
            </div>
            <div className="kv">
              <dt>Object · SHA-256</dt>
              <dd>
                <Identifier value={trace.traceSha256} label="Object hash" kind="proof" />
              </dd>
            </div>
            <div className="kv">
              <dt>Observations in this object</dt>
              <dd>{String(trace.observationCount)}</dd>
            </div>
            <div className="kv">
              <dt>Window</dt>
              <dd>{trace.windowKind}</dd>
            </div>
            {explanation === null ? null : (
              <div className="kv">
                <dt>Explanation · SHA-256</dt>
                <dd>
                  <Identifier
                    value={explanation.explanationSha256}
                    label="Explanation hash"
                    kind="proof"
                  />
                </dd>
              </div>
            )}
            <div className="kv">
              <dt>Pinned input pack · SHA-256</dt>
              <dd>
                <Identifier
                  value={result.value.provenance.inputPackSha256}
                  label="Input pack hash"
                  kind="proof"
                />
              </dd>
            </div>
            <div className="kv">
              <dt>Method release · SHA-256</dt>
              <dd>
                <Identifier
                  value={result.value.provenance.methodReleaseSha256}
                  label="Method release hash"
                  kind="proof"
                />
              </dd>
            </div>
          </dl>
          <p className="cap" style={{ marginTop: '12px' }}>
            <a href={href('/method', context)}>The Method that built this</a>
            {' · '}
            <a href={href('/developers', context)}>Download the input pack and recompute it</a>
          </p>
        </section>
      )}

      <section className="region" aria-label="Related surfaces">
        <p className="cap">
          <a href={href('/interactions', context)}>Back to Interactions</a>
          {' · '}
          <a href={href('/network', context)}>The complete network</a>
          {' · '}
          <a href={href('/dispute', context, { kind: 'trace', target: traceId })}>
            Dispute this record
          </a>
        </p>
      </section>
    </PageShell>
  );
}

/**
 * One typed event. The same address space as a Trace, because Interactions is
 * the one activity surface: an identifier's own prefix says which it is.
 */
async function EventPage({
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
      context={context}
      path={'/interactions/' + encodeURIComponent(id)}
      section="/interactions"
      masthead={
        <SurfaceHeader
          context={context}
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
              key: 'when',
              name: 'Occurred at',
              reading: 'observed',
              kind: 'term',
              value: event === null ? null : readableInstant(event.occurredAt),
              scope: 'Exact time the source recorded',
              note: 'never a relative phrase',
            },
            {
              key: 'block',
              name: 'Block',
              reading: 'observed',
              value: event === null ? null : formatCount(event.blockNumber),
              scope: 'Where the source carries this record',
              note: 'read from the captured source row',
            },
          ]}
          panelsLabel="Readings on this event"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/interactions/' + encodeURIComponent(id)}
              pin={context.pin}
            />
          }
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

      <section className="region" aria-labelledby="aan-event-proof">
        <div className="region-head">
          <h2 id="aan-event-proof">Check this record</h2>
        </div>
        <details className="disclosure">
          <summary>The Publication boundary this event was read under</summary>
          <div className="disclosure-body">
            {result.state === 'ok' && selection.state === 'ok' ? (
              <PublicationBoundary selection={selection.value} evidence={result.value.evidence} />
            ) : null}
          </div>
        </details>
        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/interactions', context)}>Back to Interactions</a>
          {' · '}
          <a href={href('/dispute', context, { kind: 'event', target: id })}>
            Dispute this record
          </a>
        </p>
      </section>
    </PageShell>
  );
}
