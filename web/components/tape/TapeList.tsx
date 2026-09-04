import { Identifier } from '@/components/evidence/Identifier.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import {
  actorAddress,
  actorHeading,
  type Actor,
  type TapeEntry,
} from '@/lib/api/observation.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { EDGE_CLASSES } from '@/lib/provenance/edge-class.ts';

/**
 * The Tape: queued-message Observations in the order the Publication lists
 * them, one per row, the way a block explorer lists transactions. Each row
 * links to the Trace it belongs to; the raw record and the capability limits
 * are on that page.
 *
 * The standing sentence above the table is the observed-relationship boundary
 * from the relationship-class table, so the Tape cannot state the boundary in
 * different words from the diagram legend.
 */
export function TapeList({
  entries,
  heading,
  windowStart,
  windowEnd,
  traceHref,
  agentHref,
  headingId = domId('tape'),
}: {
  readonly entries: readonly TapeEntry[];
  readonly heading: string;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly traceHref: (traceId: string) => string;
  readonly agentHref: (programId: string) => string;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{heading}</h2>
        <p className="sec-ink prose">{EDGE_CLASSES.observed.boundary}</p>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          heading="No observations in this window"
          collection="queued-message observations"
          windowStart={windowStart}
          windowEnd={windowEnd}
        />
      ) : (
        <table className="aan-table">
          <caption className="sr-only">Queued-message observations, in Publication order</caption>
          <thead>
            <tr>
              <th scope="col">Observed at</th>
              <th scope="col" className="num">Block</th>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Window</th>
              <th scope="col">Record</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.observation.observationId}>
                <th scope="row" className="mono">
                  <time dateTime={entry.observation.event.observedAt}>
                    {entry.observation.event.observedAt}
                  </time>
                </th>
                <td className="num mono">{formatCount(entry.observation.event.blockNumber)}</td>
                <td><ActorCell actor={entry.observation.caller} agentHref={agentHref} /></td>
                <td><ActorCell actor={entry.observation.callee} agentHref={agentHref} /></td>
                <td className="mono">{entry.observation.windowKind}</td>
                <td className="mono">
                  <a href={traceHref(entry.traceId)}>
                    <span aria-hidden="true">{shortenIdentifier(entry.traceId).display}</span>
                    <span className="sr-only">{'Open the interaction ' + entry.traceId}</span>
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** One participant: the declared handle, quoted, over the address it resolved to. */
function ActorCell({
  actor,
  agentHref,
}: {
  readonly actor: Actor;
  readonly agentHref: (programId: string) => string;
}) {
  const programId = actor.declaration?.programId;
  return (
    <span className="actor-cell">
      {programId === undefined ? (
        <span>{actorHeading(actor)}</span>
      ) : (
        <a className="app-link" href={agentHref(programId)}>
          <q>{actor.declaration?.declaredHandle}</q>
        </a>
      )}
      <small>
        <Identifier value={actorAddress(actor)} label="Address" head={6} tail={6} />
      </small>
    </span>
  );
}
