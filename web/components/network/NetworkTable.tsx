import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { hasNoObservations, type AgentRow } from '@/lib/api/network.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * The complete registered network, as a table.
 *
 * A table because the content is tabular: every cell is reachable from a row
 * header and a column header, keyboard navigation is the browser's, and a
 * screen reader can read a row without the page inventing a widget.
 *
 * Every registered application the capture saw is here, including the ones with
 * no Observation in either window. A row with zero observations is a complete
 * row: the registry declared the application, and the capture saw nothing from
 * it inside the two windows. That is a measurement, not a gap.
 */

export const ORDER_BOUNDARY =
  'Ordering only changes the sequence rows are listed in. It carries no judgment, and a position in this list says nothing about any application.';

export type NetworkOrder = 'declared_handle' | 'program_id' | 'current_observations';

export const NETWORK_ORDERS: readonly { readonly value: NetworkOrder; readonly label: string }[] = [
  { value: 'declared_handle', label: 'Declared handle' },
  { value: 'program_id', label: 'Program ID' },
  { value: 'current_observations', label: 'Observations in the current window' },
];

export type NetworkFilter = 'all' | 'observed' | 'no_observations';

export const NETWORK_FILTERS: readonly {
  readonly value: NetworkFilter;
  readonly label: string;
  readonly meaning: string;
}[] = [
  {
    value: 'all',
    label: 'Every registered application',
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
      'Applications the registry declared and that no captured record names inside either window. This is a measured result, not a missing row.',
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

export function NetworkTable({
  agents,
  agentHref,
  captionId = domId('network-table'),
}: {
  readonly agents: readonly AgentRow[];
  readonly agentHref: (programId: string) => string;
  readonly captionId?: string;
}) {
  return (
    <table className="graph-table">
      <caption id={captionId}>
        {'Registered applications in this Publication. ' + ORDER_BOUNDARY}
      </caption>
      <thead>
        <tr>
          <th scope="col">Declared handle</th>
          <th scope="col">Lifecycle, as declared</th>
          <th scope="col">Observations, current window</th>
          <th scope="col">Observations, previous window</th>
          <th scope="col">Latest observation in the captured windows</th>
          <th scope="col" className="dev-only">Program ID</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => (
          <tr key={agent.programId}>
            <th scope="row">
              <a href={agentHref(agent.programId)}>
                <q>{agent.declaredHandle}</q>
              </a>
              <span className="sr-only">
                {'. Declared handle, written by the registrant.'}
              </span>
            </th>
            <td>{agent.lifecycleStatus}</td>
            <td>{formatCount(agent.current.incidentObservations)}</td>
            <td>{formatCount(agent.previous.incidentObservations)}</td>
            <td>
              {agent.latestBoundedObservation.state === 'observed_in_captured_windows'
                ? (
                  <time dateTime={agent.latestBoundedObservation.observedAt}>
                    {agent.latestBoundedObservation.observedAt}
                  </time>
                )
                : (
                  <span>
                    None in either window
                    <span className="sr-only">
                      {'. Measured: the capture holds no observation naming this application '
                        + 'inside the two windows.'}
                    </span>
                  </span>
                )}
            </td>
            <td className="dev-only">
              <Identifier value={agent.programId} label="Program ID" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
