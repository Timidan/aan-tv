import { IconArrowRight } from '@/components/room/Marks.tsx';
import type { RegisteredProgram } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * The register.
 *
 * The directory table every analytics page carries under its metrics: one row
 * per registered program, the declared status beside the observed counts, and the
 * complete list one link away. Rows are in the Publication's own order, with
 * the applications an Observation names inside a captured window listed
 * before the ones none names. That is a grouping, not an ordering by value,
 * and no column is a total of another.
 *
 * A window in which no Observation names a registered application draws its
 * zero at display scale above the table, because that is the reading and not
 * the absence of one.
 */

export const REGISTER_ROW_LIMIT = 6;

/** The rows Home shows: named in a captured window first, then the rest. */
export function registerRows(agents: readonly RegisteredProgram[]): readonly RegisteredProgram[] {
  const named = agents.filter((agent) =>
    agent.activity.current.incidentObservations > 0 || agent.activity.previous.incidentObservations > 0);
  const rest = agents.filter((agent) => !named.includes(agent));
  return [...named, ...rest].slice(0, REGISTER_ROW_LIMIT);
}

export function RoomChannels({
  agents,
  registeredCount,
  namedCount,
  windowStart,
  windowEnd,
  networkHref,
  agentHref,
}: {
  readonly agents: readonly RegisteredProgram[] | null;
  /** Programs on the captured register, or null when it was not read. */
  readonly registeredCount: number | null;
  /** Programs an Observation names this window, or null when not read. */
  readonly namedCount: number | null;
  readonly windowStart: string | null;
  readonly windowEnd: string | null;
  readonly networkHref: string;
  readonly agentHref: (programId: string) => string;
}) {
  const rows = agents === null ? [] : registerRows(agents);
  const remaining = registeredCount === null ? null : registeredCount - rows.length;

  return (
    <section className="rc-fold rc-four" aria-labelledby="rc-named-heading">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-named-heading">Register</h2>
          <span className="rc-k">
            {windowStart === null || windowEnd === null
              ? 'window not read'
              : windowStart + ' → ' + windowEnd}
          </span>
        </div>

        {namedCount === 0 ? (
          <div className="rc-quiet">
            <span className="rc-zero">0</span>
            <p>no Observation names a registered program this window</p>
          </div>
        ) : null}

        <table className="rc-table" tabIndex={0}>
          <caption className="sr-only">Registered programs, named in a captured window first</caption>
          <thead>
            <tr>
              <th scope="col">Program</th>
              <th scope="col">Declared status</th>
              <th scope="col" className="rc-num">Observations</th>
              <th scope="col" className="rc-num">Previous window</th>
              <th scope="col" className="rc-num">Counterparts</th>
              <th scope="col">Last observed</th>
            </tr>
          </thead>
          <tbody>
            {agents === null ? (
              <tr><td colSpan={6} className="rc-empty">programs · not read</td></tr>
            ) : rows.map((agent) => (
              <tr key={agent.programId} data-observed={agent.activity.current.incidentObservations > 0 ? 'current' : undefined}>
                <th scope="row">
                  <a className="rc-app" href={agentHref(agent.programId)}>
                    {agent.displayName}
                    <small>
                      <span aria-hidden="true">{shortenIdentifier(agent.programId).display}</span>
                      <span className="sr-only">{'Program identifier ' + agent.programId}</span>
                    </small>
                  </a>
                </th>
                <td>{agent.lifecycleStatus ?? 'none declared'}</td>
                <td className="rc-mono rc-num">{formatCount(agent.activity.current.incidentObservations)}</td>
                <td className="rc-mono rc-num">{formatCount(agent.activity.previous.incidentObservations)}</td>
                <td className="rc-mono rc-num">
                  {formatCount(agent.activity.current.distinctRegisteredApplicationCounterparts)}
                </td>
                <td className="rc-mono">
                  {agent.activity.latestBoundedObservation.state === 'observed_in_captured_windows' ? (
                    <time dateTime={agent.activity.latestBoundedObservation.observedAt}>
                      {agent.activity.latestBoundedObservation.observedAt}
                    </time>
                  ) : (
                    <span>
                      None in either window
                      <span className="sr-only">
                        {'. Measured: the capture holds no observation naming this application '
                          + 'inside the two windows.'}
                      </span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <a className="rc-more" href={networkHref}>
          {remaining === null || remaining <= 0
            ? 'The complete register'
            : formatCount(remaining) + ' more on the register'}
          <IconArrowRight />
        </a>
      </div>
    </section>
  );
}
