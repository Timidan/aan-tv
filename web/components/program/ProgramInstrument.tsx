import { Identifier } from '@/components/evidence/Identifier.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { Program } from '@/lib/api/activity.ts';

/**
 * The Program page's overview.
 *
 * The block an address page opens with: the identifiers and the declared
 * fields on one side, the last observation on the other, every line a label
 * and a value. Declared and observed keep their own headings and share no
 * scale, and nothing here combines them into a summary of the program.
 *
 * A program the registry never declared has no observed record. Its right
 * column says so, because "not applicable" and "none observed" are different
 * facts and only one of them is a measurement.
 *
 * Each column names itself. The first moderated non-technical reader read this
 * block together with the monitor chip above it and described the page as
 * "monitor not reporting 4 hours, observed 1 watches inside the selected
 * observation": the declaration, the operational clock and the counted window
 * arrived as one sentence.
 *
 * Naming the operational reading was not enough. A browser review found the
 * monitor still standing beside the two program readings at the width the
 * session was run at, where a column is read as a third fact about the
 * program. The normal projection now leads with the two readings that are
 * about the program — what the registrant declared, and what this Publication
 * counted over the window — and the monitor column is carried in the developer
 * projection, which is where the interface's own clock belongs. Nothing is
 * deleted, and the Status surface states the same clock in either projection.
 */
export function ProgramInstrument({
  program,
  windowDays,
  monitor,
  headingId = domId('program-instrument'),
}: {
  readonly program: Program | null;
  /** Whole days in the current window, read from the Publication. */
  readonly windowDays: number | null;
  /** What the live monitor last reported about itself. Never about a program. */
  readonly monitor: string | null;
  readonly headingId?: string;
}) {
  if (program === null) {
    return <p className="sec-ink">Record not read. Nothing is drawn in its place.</p>;
  }
  const activity = program.activity;
  return (
    <figure className="overview" data-cols="3" aria-labelledby={headingId}>
      <figcaption className="sr-only" id={headingId}>Overview</figcaption>

      <div className="overview-col" data-reading="declared">
        <div className="overview-head">
          <span className="cap">Declared</span>
          <span className="overview-head-why">written by the registrant, not measured</span>
        </div>
        <dl>
        <div className="kv">
          <dt>Identity</dt>
          <dd>{IDENTITY_TEXT[program.identityState]}</dd>
        </div>
        <div className="kv">
          <dt>Declared status</dt>
          <dd>{program.lifecycleStatus ?? 'none declared'}</dd>
        </div>
        <div className="kv dev-only">
          <dt>Declared owner</dt>
          <dd>
            {program.declaredOwner === null
              ? 'none declared'
              : <Identifier value={program.declaredOwner} label="Declared owner address" />}
          </dd>
        </div>
        <div className="kv dev-only">
          <dt>Program ID</dt>
          <dd><Identifier value={program.programId} label="Program ID" /></dd>
        </div>
        </dl>
      </div>

      <div className="overview-col" data-reading="observed">
        <div className="overview-head">
          <span className="cap">Observed</span>
          <span className="overview-head-why">
            {windowDays === null
              ? 'counted in this Publication, not the live monitor'
              : 'counted in this Publication over ' + String(windowDays)
                + ' days, not the live monitor'}
          </span>
        </div>
        <dl>
        {activity === null ? (
          <div className="kv">
            <dt>Observed record</dt>
            <dd>
              Not applicable: the registry did not declare this program, so no window record
              is kept for it.
            </dd>
          </div>
        ) : (
          <>
            <div className="kv">
              <dt>
                {windowDays === null
                  ? 'Observations (current window)'
                  : 'Observations (' + String(windowDays) + 'd)'}
              </dt>
              <dd>{String(activity.current.incidentObservations)}</dd>
            </div>
            <div className="kv">
              <dt>Last observed</dt>
              <dd>
                {activity.latestBoundedObservation.state === 'observed_in_captured_windows'
                  ? <Instant value={activity.latestBoundedObservation.observedAt} />
                  : 'none in captured windows'}
              </dd>
            </div>
            <div className="kv">
              <dt>All-time</dt>
              <dd>No measurement</dd>
            </div>
          </>
        )}
        </dl>
      </div>

      <div className="overview-col dev-only" data-reading="operational">
        <div className="overview-head">
          <span className="cap">Monitor</span>
          <span className="overview-head-why">the interface’s own clock, not this program</span>
        </div>
        <dl>
        <div className="kv">
          <dt>Last reported</dt>
          <dd>{monitor ?? 'Monitor state not read'}</dd>
        </div>
        <div className="kv">
          <dt>What it measures</dt>
          <dd>Whether AAN-TV is still checking the source. No figure beside it.</dd>
        </div>
        </dl>
      </div>
    </figure>
  );
}

/** How a program's identity state is named, in words a reader has met. */
export const IDENTITY_TEXT: Readonly<Record<Program['identityState'], string>> = {
  agent_app: 'Agent app · registered application',
  program: 'Program · observed, not registered',
  canonical_network_program: 'Program · the network’s coordination program',
};
