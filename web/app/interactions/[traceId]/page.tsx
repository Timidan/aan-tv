import { notFound } from 'next/navigation';

import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { ExplanationPanel } from '@/components/explanation/ExplanationPanel.tsx';
import { TraceDiagram } from '@/components/graph/TraceDiagram.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { DecodingState } from '@/components/interaction/DecodingState.tsx';
import { StructureIndex } from '@/components/interaction/StructureIndex.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { parseTraceResponseData } from '@/lib/explanation/parse.ts';
import { TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';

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

const TRACE_ID = /^trace_[a-f0-9]{64}$/;
const CLUSTER_ID = /^cluster_[a-f0-9]{64}$/;

export default async function InteractionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly traceId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { traceId } = await params;
  const isCluster = CLUSTER_ID.test(traceId);
  if (!isCluster && !TRACE_ID.test(traceId)) notFound();

  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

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

  return (
    <PageShell
      context={context}
      path="/tape"
      masthead={
        <Masthead
          eyebrow={isCluster ? 'Context cluster' : 'Interaction'}
          headline={
            kindText === null
              ? <>One observed object</>
              : <>{kindText.label}</>
          }
          deck={
            <>
              {kindText === null
                ? 'What the captured records say about this object, and what they cannot say.'
                : kindText.meaning}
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
                  {trace === null ? null : (
                    <span className={trace.kind === 'context_cluster' ? 'tag tag-context' : 'tag'}>
                      {trace.windowKind === 'current' ? 'Current window' : 'Previous window'}
                    </span>
                  )}
                  <span className="mono sec-ink">
                    <span className="cap">Object</span>
                    <Identifier value={traceId} label="Object identifier" />
                  </span>
                </>
              ),
            },
          ]}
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
      {result.state === 'ok' && selection.state === 'ok' ? (
        <PublicationBoundary selection={selection.value} evidence={result.value.evidence} />
      ) : null}

      {result.state === 'ok' ? null : (
        <div className="region">
          <EvidenceUnavailable
            result={result}
            heading="Interaction not read"
            what="Nothing about this object is shown, because it could not be read from this Publication."
          />
        </div>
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
            if (target.kind === 'observation') return href('/tape', context);
            return null;
          }}
        />
      )}

      {trace === null ? null : (
        <section className="region" aria-labelledby="aan-relationships">
          <div className="region-head">
            <h2 id="aan-relationships">Participants and relationships</h2>
            <p className="sec-ink prose">
              {'The table is the record. The diagram beside it is a static illustration of the '
                + 'same rows, and nothing on this page depends on being able to see it.'}
            </p>
          </div>
          <TraceDiagram graph={trace} />
        </section>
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
        <section className="region dev-only" aria-labelledby="aan-object-provenance">
          <div className="region-head">
            <h2 id="aan-object-provenance">Object provenance</h2>
          </div>
          <dl className="kv-columns">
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
    </PageShell>
  );
}
