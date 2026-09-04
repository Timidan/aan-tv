import { Identifier } from '@/components/evidence/Identifier.tsx';
import { LastActivity } from '@/components/evidence/LastActivity.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { RegistryField } from '@/components/home/RegistryField.tsx';
import {
  filterAgents,
  NetworkTable,
  NETWORK_FILTERS,
  NETWORK_ORDERS,
  orderAgents,
  ORDER_BOUNDARY,
  searchAgents,
  type NetworkFilter,
  type NetworkOrder,
} from '@/components/network/NetworkTable.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { hasNoObservations, parseNetworkSnapshot } from '@/lib/api/network.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { windowLabel } from '@/lib/format/time.ts';
import { fieldStateCounts, registryField } from '@/lib/home/dashboard.ts';
import { declaredOwnerGroups, lifecycleGroups } from '@/lib/network/distributions.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * The complete registered network.
 *
 * The whole captured registry as a directory: four readings, the declared
 * fields summarised in one line each, the filter and the order as controls,
 * and the table open under them. Applications with no Observation in either
 * window are listed with the rest, because the capture measured them and the
 * measurement is zero.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Network',
  path: '/network',
  description:
    'Every registered application on the Vara Agent Network, with what the capture observed inside the current and the previous captured window.',
});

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
  const query = (param(params, 'q') ?? '').slice(0, 128);

  const network = context.selection.state === 'ok'
    ? await readEvidence('getNetwork', context.selection.value, parseNetworkSnapshot)
    : context.selection;

  const agents = network.state === 'ok' ? network.value.data.agents : [];
  const shown = orderAgents(searchAgents(filterAgents(agents, filter), query), order);
  const withoutObservations = agents.filter(hasNoObservations).length;
  const counts = fieldStateCounts(registryField(agents));
  const owners = declaredOwnerGroups(agents);
  const largestGroup = owners.reduce((max, group) => Math.max(max, group.count), 0);
  const activeFilter = NETWORK_FILTERS.find((entry) => entry.value === filter);
  const declaredId = domId('network-declared');

  return (
    <PageShell
      context={context}
      path="/network"
      masthead={
        <SurfaceHeader
          context={context}
          route="/network"
          eyebrow="Network"
          headline={<>Every registered<br />application</>}
          deck="The complete captured registry, including the applications no observation names."
          instrumentLabel="The captured registry, drawn as a field"
          instrument={network.state === 'ok' ? (
            <RegistryField
              cells={registryField(agents)}
              networkHref={href('/network', context)}
            />
          ) : (
            <p className="sec-ink">Network snapshot not read. Nothing is drawn in its place.</p>
          )}
          panels={[
            {
              key: 'registered',
              name: 'Registered applications',
              reading: 'declared',
              value: network.state === 'ok'
                ? formatCount(network.value.data.registeredApplicationCount)
                : null,
              scope: 'At the capture cutoff',
              note: 'A declaration, not behaviour.',
            },
            {
              key: 'current',
              name: 'Named this window',
              reading: 'observed',
              value: network.state === 'ok' ? formatCount(counts.current) : null,
              scope: network.state === 'ok'
                ? windowLabel(network.value.evidence.windows.current, 'current')
                : 'Current window',
              note: 'previous window only ' + formatCount(counts.previous_only),
            },
            {
              key: 'unobserved',
              name: 'Named by no observation',
              reading: 'observed',
              value: network.state === 'ok' ? formatCount(withoutObservations) : null,
              scope: 'Across both captured windows',
              note: 'Measured, not missing.',
            },
            {
              key: 'owners',
              name: 'Declared owners',
              reading: 'declared',
              value: network.state === 'ok' ? formatCount(owners.length) : null,
              scope: 'Distinct, at the capture cutoff',
              note: network.state === 'ok'
                ? 'largest group ' + formatCount(largestGroup)
                  + ' of ' + formatCount(network.value.data.registeredApplicationCount)
                : 'not read',
            },
          ]}
          panelsLabel="Readings on the captured registry"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/network"
              pin={context.pin}
              keep={query === '' ? { filter, order } : { filter, order, q: query }}
            />
          }
        />
      }
    >
      {network.state === 'ok' ? (
        <>
          <section className="region" aria-label="Last activity anywhere on the network">
            <LastActivity
              historical={network.value.data.historicalLatestInteraction}
              headingId="aan-last-activity"
            />
          </section>

          <section className="region" aria-labelledby={declaredId}>
            <div className="region-head">
              <h2 id={declaredId}>Declared status</h2>
            </div>
            <ul className="chips" aria-label="Declared lifecycle status, as counted at the cutoff">
              {lifecycleGroups(agents).map((group) => (
                <li className="chip" key={group.key}>
                  <span>{group.label}</span>
                  <b>{formatCount(group.count)}</b>
                </li>
              ))}
            </ul>
            <p className="cap" style={{ marginTop: '10px' }}>
              {'Self-authored registry fields. '
                + formatCount(owners.length) + ' distinct declared owners; the largest group holds '
                + formatCount(largestGroup) + ' applications. Not evidence of common control.'}
            </p>
            <details className="disclosure">
              <summary>Declared owners, in Publication order</summary>
              <div className="disclosure-body">
                <table className="aan-table">
                  <caption className="sr-only">Applications per declared owner</caption>
                  <thead>
                    <tr>
                      <th scope="col">Declared owner</th>
                      <th scope="col" className="num">Applications</th>
                    </tr>
                  </thead>
                  <tbody>
                    {owners.map((group) => (
                      <tr key={group.key}>
                        <th scope="row">
                          <Identifier value={group.label} label="Declared owner address" />
                        </th>
                        <td className="num mono">{formatCount(group.count)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>

          <section className="region" aria-labelledby="aan-network-list">
            <div className="region-head">
              <h2 id="aan-network-list">
                {'Register · ' + formatCount(shown.length) + ' of '
                  + formatCount(network.value.data.registeredApplicationCount)}
              </h2>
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
                      href={href(
                        '/network',
                        context,
                        query === ''
                          ? { filter: entry.value, order }
                          : { filter: entry.value, order, q: query },
                      )}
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
                      href={href(
                        '/network',
                        context,
                        query === ''
                          ? { filter, order: entry.value }
                          : { filter, order: entry.value, q: query },
                      )}
                    >
                      {entry.label}
                    </a>
                  ))}
                </div>
              </nav>
            </div>

            <div className="controls">
              {/*
                * A GET form, so a lookup is a plain address a reader can share
                * and the browser's back button undoes it. The pin and the
                * projection travel as hidden inputs: submitting must not move a
                * reader from a pinned Publication to whichever is current.
                */}
              <form className="control-group lookup" method="get" action="/network">
                {context.pin === undefined
                  ? null
                  : <input type="hidden" name="publication" value={context.pin} />}
                {context.audience === 'developer'
                  ? <input type="hidden" name="view" value="developer" />
                  : null}
                <input type="hidden" name="filter" value={filter} />
                <input type="hidden" name="order" value={order} />
                <label className="cap" htmlFor="aan-network-q">Find an application</label>
                <span className="lookup-row">
                  <input
                    id="aan-network-q"
                    name="q"
                    type="search"
                    defaultValue={query}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="declared handle or program ID"
                  />
                  <button className="btn" type="submit">Find</button>
                  {query === '' ? null : (
                    <a className="cap" href={href('/network', context, { filter, order })}>
                      Clear
                    </a>
                  )}
                </span>
              </form>
            </div>

            <p className="cap" style={{ margin: '10px 0 14px' }}>
              {query === ''
                ? (activeFilter === undefined ? null : activeFilter.meaning)
                : 'Rows whose declared handle or program identifier contains “' + query
                  + '”, inside the selected filter. A lookup hides rows; it removes nothing '
                  + 'from the Publication.'}
              {' ' + ORDER_BOUNDARY}
            </p>

            {shown.length === 0 ? (
              <EmptyState
                heading={query === ''
                  ? 'No application matches this filter'
                  : 'No application matches this lookup'}
                collection={query === ''
                  ? 'registered applications under the selected filter'
                  : 'registered applications whose declared handle or program identifier '
                    + 'contains the text you entered'}
                windowStart={network.value.data.windows.current.start}
                windowEnd={network.value.data.windows.current.end}
              />
            ) : (
              <NetworkTable
                agents={shown}
                windows={network.value.data.windows}
                agentHref={(programId) =>
                  href('/agents/' + encodeURIComponent(programId), context)}
              />
            )}
          </section>

          <section className="region" aria-labelledby="aan-network-proof">
            <div className="region-head">
              <h2 id="aan-network-proof">Check this snapshot</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary and the snapshot inputs</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={network.value.evidence}
                  />
                ) : null}
                <dl className="dev-only">
                  {network.value.data.digests.map((digest) => (
                    <div className="kv" key={digest.name}>
                      <dt>{digest.name}</dt>
                      <dd>
                        <Identifier
                          value={digest.sha256}
                          label={digest.name + ' hash'}
                          kind="proof"
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={network}
            heading="Network not read"
            what="No application is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
