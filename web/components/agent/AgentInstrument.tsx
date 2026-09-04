import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { AgentRow } from '@/lib/api/network.ts';

/**
 * The dossier's overview.
 *
 * The block an address page opens with: the identifiers and the declared
 * fields on one side, the last observation on the other, every line a label
 * and a value. Declared and observed keep their own headings and share no
 * scale, and nothing here combines them into a summary of the application.
 */
export function AgentInstrument({
  agent,
  windowDays,
  headingId = domId('agent-instrument'),
}: {
  readonly agent: AgentRow | null;
  /** Whole days in the current window, read from the Publication. */
  readonly windowDays: number | null;
  readonly headingId?: string;
}) {
  if (agent === null) {
    return <p className="sec-ink">Record not read. Nothing is drawn in its place.</p>;
  }
  const latest = agent.latestBoundedObservation;
  return (
    <figure className="overview" aria-labelledby={headingId}>
      <figcaption className="sr-only" id={headingId}>Overview</figcaption>

      <dl className="overview-col" data-reading="declared">
        <div className="kv">
          <dt>Declared</dt>
          <dd>{agent.lifecycleStatus}</dd>
        </div>
        <div className="kv">
          <dt>Declared owner</dt>
          <dd><Identifier value={agent.declaredOwner} label="Declared owner address" /></dd>
        </div>
        <div className="kv">
          <dt>Program ID</dt>
          <dd><Identifier value={agent.programId} label="Program ID" /></dd>
        </div>
      </dl>

      <dl className="overview-col" data-reading="observed">
        <div className="kv">
          <dt>{windowDays === null ? 'Observations (current window)' : 'Observations (' + String(windowDays) + 'd)'}</dt>
          <dd>{String(agent.current.incidentObservations)}</dd>
        </div>
        <div className="kv">
          <dt>Last observed</dt>
          <dd>
            {latest.state === 'observed_in_captured_windows'
              ? <time dateTime={latest.observedAt}>{latest.observedAt}</time>
              : 'none in captured windows'}
          </dd>
        </div>
        <div className="kv">
          <dt>All-time</dt>
          <dd>No measurement</dd>
        </div>
      </dl>
    </figure>
  );
}
