import { Identifier } from '@/components/evidence/Identifier.tsx';
import { MeasureGrid, MeasureTile } from '@/components/evidence/Measure.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import {
  filterAgents,
  NetworkTable,
  NETWORK_FILTERS,
  NETWORK_ORDERS,
  orderAgents,
  ORDER_BOUNDARY,
  type NetworkFilter,
  type NetworkOrder,
} from '@/components/network/NetworkTable.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { hasNoObservations, parseNetworkSnapshot } from '@/lib/api/network.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';

/**
 * The complete registered network.
 *
 * The whole captured registry, in one table, with the filter and the order
 * stated in words above it. Applications with no Observation in either window
 * are listed with the rest; they are not moved to the bottom, greyed out, or
 * left off, because the capture measured them and the measurement is zero.
 */

export const dynamic = 'force-dynamic';

function readOrder(value: string | undefined): NetworkOrder {
  return NETWORK_ORDERS.some((entry) => entry.value === value)
    ? (value as NetworkOrder)
    : 'declared_handle';
}

function readFilter(value: string | undefined): NetworkFilter {
  return NETWORK_FILTERS.some((entry) => entry.value === value)
    ? (value as NetworkFilter)
    : 'all';
}

export default async function NetworkPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const order = readOrder(param(params, 'order'));
  const filter = readFilter(param(params, 'filter'));

  const network = context.selection.state === 'ok'
    ? await readEvidence('getNetwork', context.selection.value, parseNetworkSnapshot)
    : context.selection;

  const agents = network.state === 'ok' ? network.value.data.agents : [];
  const shown = orderAgents(filterAgents(agents, filter), order);
  const withoutObservations = agents.filter(hasNoObservations).length;
  const activeFilter = NETWORK_FILTERS.find((entry) => entry.value === filter);

  return (
    <PageShell
      context={context}
      path="/network"
      masthead={
        <Masthead
          eyebrow="Network"
          headline={<>Every registered<br />application</>}
          deck={
            <>
              The complete captured registry, including the applications no observation names. A
              declaration is a statement an application made about itself. It is not evidence that
              the application did anything.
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
                  {context.selection.state === 'ok' ? (
                    <span className="mono sec-ink">
                      <span className="cap">Publication</span>
                      <Identifier
                        value={context.selection.value.publicationId}
                        label="Publication ID"
                        kind="proof"
                      />
                    </span>
                  ) : null}
                </>
              ),
            },
          ]}
          controls={
            <AudienceSwitch audience={context.audience} basePath="/network" pin={context.pin} />
          }
        />
      }
    >
      {network.state === 'ok' && context.selection.state === 'ok' ? (
        <PublicationBoundary
          selection={context.selection.value}
          evidence={network.value.evidence}
        />
      ) : null}

      {network.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-network-totals">
            <div className="region-head">
              <h2 id="aan-network-totals">What the capture saw</h2>
            </div>
            <MeasureGrid>
              <MeasureTile
                name="Registered applications"
                value={network.value.data.registeredApplicationCount}
                scope="At the capture cutoff"
                note="Every one of them is listed below."
              />
              <MeasureTile
                name="Named by no observation"
                value={withoutObservations}
                scope="Across both captured windows"
                note="Measured, not missing. The registry declared them and the capture saw no record naming them."
              />
            </MeasureGrid>
            <p className="cap" style={{ marginTop: '12px' }}>
              {'Evidence cutoff block '}
              <span className="mono">{String(network.value.data.evidenceCutoffBlock)}</span>
              {'. A block number is a position in the chain, so it is written without digit '
                + 'grouping.'}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-network-controls">
            <div className="region-head">
              <h2 id="aan-network-controls">Filter and order</h2>
              <p className="sec-ink prose">{ORDER_BOUNDARY}</p>
            </div>

            <div className="controls">
              <nav className="control-group" aria-labelledby="aan-filter-label">
                <span className="cap" id="aan-filter-label">Filter</span>
                <div className="control-links">
                  {NETWORK_FILTERS.map((entry) => (
                    <a
                      key={entry.value}
                      className="control-link"
                      aria-current={entry.value === filter ? 'page' : undefined}
                      href={href('/network', context, { filter: entry.value, order })}
                    >
                      {entry.label}
                    </a>
                  ))}
                </div>
              </nav>

              <nav className="control-group" aria-labelledby="aan-order-label">
                <span className="cap" id="aan-order-label">Order</span>
                <div className="control-links">
                  {NETWORK_ORDERS.map((entry) => (
                    <a
                      key={entry.value}
                      className="control-link"
                      aria-current={entry.value === order ? 'page' : undefined}
                      href={href('/network', context, { filter, order: entry.value })}
                    >
                      {entry.label}
                    </a>
                  ))}
                </div>
              </nav>
            </div>

            <p className="sec-ink prose" style={{ marginTop: '12px' }}>
              {activeFilter === undefined ? null : activeFilter.meaning}
              {' Ties are broken by program ID, so this sequence is the same on every render.'}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-network-list">
            <div className="region-head">
              <h2 id="aan-network-list">The registry</h2>
              <p className="sec-ink prose">
                {'Declared handles and declared owners are written by the registrant. They are '
                  + 'quoted here as source data and are never adopted as this product’s own '
                  + 'wording.'}
              </p>
            </div>
            <NetworkTable
              agents={shown}
              agentHref={(programId) => href('/agents/' + encodeURIComponent(programId), context)}
            />
          </section>

          <section className="region dev-only" aria-labelledby="aan-network-digests">
            <div className="region-head">
              <h2 id="aan-network-digests">Snapshot inputs</h2>
            </div>
            <dl>
              {network.value.data.digests.map((digest) => (
                <div className="kv" key={digest.name}>
                  <dt>{digest.name}</dt>
                  <dd>
                    <Identifier value={digest.sha256} label={digest.name + ' hash'} kind="proof" />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={network}
            heading="Network not read"
            what="No application is listed, because the network snapshot could not be read from this Publication."
          />
        </div>
      )}
    </PageShell>
  );
}
