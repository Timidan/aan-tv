import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { RegisteredProgram } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * The register, as a table.
 *
 * The directory every analytics page carries: one row per registered program,
 * the declared status beside the observed counts, the identifiers in mono. A
 * row with zero observations is a complete row: the registry declared the
 * program, and the capture saw nothing from it inside the two windows. That is
 * a measurement, not a gap.
 */

/** True when the captured windows hold no Observation naming this program. */
export function hasNoObservations(program: RegisteredProgram): boolean {
  return program.activity.current.incidentObservations === 0
    && program.activity.previous.incidentObservations === 0;
}

export const ORDER_BOUNDARY =
  'Ordering only changes the sequence rows are listed in. It carries no judgment, and a position in this list says nothing about any program.';

export type ProgramOrder = 'declared_handle' | 'program_id' | 'current_observations';

export const PROGRAM_ORDERS: readonly { readonly value: ProgramOrder; readonly label: string }[] = [
  { value: 'declared_handle', label: 'Handle' },
  { value: 'program_id', label: 'Program ID' },
  { value: 'current_observations', label: 'Observations' },
];

export type ProgramFilter = 'all' | 'observed' | 'no_observations';

export const PROGRAM_FILTERS: readonly {
  readonly value: ProgramFilter;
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
    meaning: 'Programs a queued-message record names inside one of the two captured windows.',
  },
  {
    value: 'no_observations',
    label: 'Named by no observation',
    meaning:
      'Programs the registry declared and that no captured record names inside either window. Measured, not missing.',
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
export function orderPrograms(
  agents: readonly RegisteredProgram[],
  order: ProgramOrder,
): readonly RegisteredProgram[] {
  return [...agents].sort((left, right) => {
    if (order === 'program_id') return compare(left.programId, right.programId);
    if (order === 'current_observations') {
      const byCount = right.activity.current.incidentObservations
        - left.activity.current.incidentObservations;
      if (byCount !== 0) return byCount;
      return compare(left.programId, right.programId);
    }
    const byHandle = compare(left.displayName.toLowerCase(), right.displayName.toLowerCase());
    return byHandle !== 0 ? byHandle : compare(left.programId, right.programId);
  });
}

export function filterPrograms(
  agents: readonly RegisteredProgram[],
  filter: ProgramFilter,
): readonly RegisteredProgram[] {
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
export function searchPrograms(agents: readonly RegisteredProgram[], query: string): readonly RegisteredProgram[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return agents;
  return agents.filter((agent) =>
    agent.displayName.toLowerCase().includes(needle)
    || agent.programId.toLowerCase().includes(needle));
}

export function ProgramTable({
  agents,
  programHref,
  windows,
  captionId = domId('program-table'),
}: {
  readonly agents: readonly RegisteredProgram[];
  readonly programHref: (programId: string) => string;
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
        {'Registered programs in this Publication. ' + ORDER_BOUNDARY}
      </caption>
      <thead>
        <tr>
          <th scope="col">Program</th>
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
            data-observed={agent.activity.current.incidentObservations > 0 ? 'current' : undefined}
          >
            <th scope="row">
              <a className="app-link" href={programHref(agent.programId)}>
                <q>{agent.displayName}</q>
                <small aria-hidden="true">{shortenIdentifier(agent.programId).display}</small>
              </a>
              <span className="sr-only">
                {'. Declared handle, written by the registrant. Program identifier '
                  + agent.programId}
              </span>
            </th>
            <td>{agent.lifecycleStatus ?? 'none declared'}</td>
            <td className="mono">
              <Identifier value={agent.declaredOwner} label="Declared owner" head={6} tail={6} />
            </td>
            <td className="num mono">{formatCount(agent.activity.current.incidentObservations)}</td>
            <td className="num mono">{formatCount(agent.activity.previous.incidentObservations)}</td>
            <td className="num mono">
              {formatCount(agent.activity.current.distinctRegisteredApplicationCounterparts)}
            </td>
            <td className="mono">
              {agent.activity.latestBoundedObservation.state === 'observed_in_captured_windows'
                ? (
                  <time dateTime={agent.activity.latestBoundedObservation.observedAt}>
                    {agent.activity.latestBoundedObservation.observedAt}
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
