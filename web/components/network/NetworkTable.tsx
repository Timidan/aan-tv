import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { hasNoObservations, type AgentRow } from '@/lib/api/network.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * The complete registered network, as a table.
 *
 * The directory every analytics page carries: one row per application, the
 * declared status beside the observed counts, the identifiers in mono. A row
 * with zero observations is a complete row: the registry declared the
 * application, and the capture saw nothing from it inside the two windows.
 * That is a measurement, not a gap.
 */

export const ORDER_BOUNDARY =
  'Ordering only changes the sequence rows are listed in. It carries no judgment, and a position in this list says nothing about any application.';

export type NetworkOrder = 'declared_handle' | 'program_id' | 'current_observations';

export const NETWORK_ORDERS: readonly { readonly value: NetworkOrder; readonly label: string }[] = [
  { value: 'declared_handle', label: 'Handle' },
  { value: 'program_id', label: 'Program ID' },
  { value: 'current_observations', label: 'Observations' },
];

export type NetworkFilter = 'all' | 'observed' | 'no_observations';

export const NETWORK_FILTERS: readonly {
  readonly value: NetworkFilter;
  readonly label: string;
  readonly meaning: string;
}[] = [
  {
    value: 'all',
    label: 'All',
    meaning: 'The complete captured registry, with nothing removed.',
  },
  {
    value: 'observed',
    label: 'Named by an observation',
    meaning: 'Applications a queued-message record names inside one of the two captured windows.',
  },
  {
    value: 'no_observations',
    label: 'Named by no observation',
    meaning:
      'Applications the registry declared and that no captured record names inside either window. Measured, not missing.',
  },
];

function compare(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * Order the rows deterministically.
 *
 * Every comparison falls back to the program ID, so the same Publication
 * produces the same sequence on every render and a reader can compare two
 * loads of this page byte for byte.
 */
export function orderAgents(
  agents: readonly AgentRow[],
  order: NetworkOrder,
): readonly AgentRow[] {
  return [...agents].sort((left, right) => {
    if (order === 'program_id') return compare(left.programId, right.programId);
    if (order === 'current_observations') {
      const byCount = right.current.incidentObservations - left.current.incidentObservations;
      if (byCount !== 0) return byCount;
      return compare(left.programId, right.programId);
    }
    const byHandle = compare(left.declaredHandle.toLowerCase(), right.declaredHandle.toLowerCase());
    return byHandle !== 0 ? byHandle : compare(left.programId, right.programId);
  });
}

export function filterAgents(
  agents: readonly AgentRow[],
  filter: NetworkFilter,
): readonly AgentRow[] {
  if (filter === 'observed') return agents.filter((agent) => !hasNoObservations(agent));
  if (filter === 'no_observations') return agents.filter(hasNoObservations);
  return agents;
}

/**
 * Find rows by declared handle or program identifier.
 *
 * A substring match over two fields the Publication already carries. It is a
 * lookup: matching rows keep the order they were already in,
 * and a row is either named by the text or it is not.
 */
export function searchAgents(agents: readonly AgentRow[], query: string): readonly AgentRow[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return agents;
  return agents.filter((agent) =>
    agent.declaredHandle.toLowerCase().includes(needle)
    || agent.programId.toLowerCase().includes(needle));
}

export function NetworkTable({
  agents,
  agentHref,
  windows,
  captionId = domId('network-table'),
}: {
  readonly agents: readonly AgentRow[];
  readonly agentHref: (programId: string) => string;
  /**
   * The two half-open windows every count in this table was taken inside.
   * Printed once on the header rather than repeated in 97 cells.
   */
  readonly windows?: {
    readonly current: { readonly start: string; readonly end: string };
    readonly previous: { readonly start: string; readonly end: string };
  };
  readonly captionId?: string;
}) {
  return (
    /*
     * Below 719px this table is its own sideways scroller, and a region that
     * scrolls has to be reachable by keyboard or its right-hand columns are
     * only readable with a pointer. The tab stop sits on the table itself
     * rather than on a wrapper: a wrapper would need a role to be named, and
     * any such role would sit between the table and its rows. The caption
     * already names it, so the focus stop announces what it scrolls.
     */
    <table className="aan-table" tabIndex={0}>
      <caption className="sr-only" id={captionId}>
        {'Registered applications in this Publication. ' + ORDER_BOUNDARY}
      </caption>
      <thead>
        <tr>
          <th scope="col">Application</th>
          <th scope="col">Declared status</th>
          <th scope="col">Declared owner</th>
          <th scope="col" className="num">
            Observations
            {windows === undefined ? null : (
              <span className="th-sub">
                {windows.current.start + ' → ' + windows.current.end}
              </span>
            )}
          </th>
          <th scope="col" className="num">
            Previous window
            {windows === undefined ? null : (
              <span className="th-sub">
                {windows.previous.start + ' → ' + windows.previous.end}
              </span>
            )}
          </th>
          <th scope="col" className="num">
            Counterparts
            <span className="th-sub">registered applications</span>
          </th>
          <th scope="col">
            Last observed
            <span className="th-sub">in either window</span>
          </th>
          <th scope="col" className="dev-only">Program ID</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => (
          <tr
            key={agent.programId}
            data-observed={agent.current.incidentObservations > 0 ? 'current' : undefined}
          >
            <th scope="row">
              <a className="app-link" href={agentHref(agent.programId)}>
                <q>{agent.declaredHandle}</q>
                <small aria-hidden="true">{shortenIdentifier(agent.programId).display}</small>
              </a>
              <span className="sr-only">
                {'. Declared handle, written by the registrant. Program identifier '
                  + agent.programId}
              </span>
            </th>
            <td>{agent.lifecycleStatus}</td>
            <td className="mono">
              <Identifier value={agent.declaredOwner} label="Declared owner" head={6} tail={6} />
            </td>
            <td className="num mono">{formatCount(agent.current.incidentObservations)}</td>
            <td className="num mono">{formatCount(agent.previous.incidentObservations)}</td>
            <td className="num mono">
              {formatCount(agent.current.distinctRegisteredApplicationCounterparts)}
            </td>
            <td className="mono">
              {agent.latestBoundedObservation.state === 'observed_in_captured_windows'
                ? (
                  <time dateTime={agent.latestBoundedObservation.observedAt}>
                    {agent.latestBoundedObservation.observedAt}
                  </time>
                )
                : (
                  <span>
                    None
                    <span className="sr-only">
                      {'. Measured: the capture holds no observation naming this application '
                        + 'inside the two windows.'}
                    </span>
                  </span>
                )}
            </td>
            <td className="dev-only mono">
              <Identifier value={agent.programId} label="Program ID" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
