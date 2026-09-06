import { Identifier } from '@/components/evidence/Identifier.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { IDENTITY_TEXT } from '@/components/program/ProgramInstrument.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceWindow } from '@/lib/api/model.ts';
import type { Program, ProgramWindowCounts, RegisteredProgram } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { signalLensLabel, signalsOfFamily, type Signal } from '@/lib/api/signals.ts';
import { windowLabel } from '@/lib/format/time.ts';

/**
 * One Program.
 *
 * The page keeps five things apart, because they are five different kinds of
 * fact:
 *
 *   declarations  what the registrant wrote about itself, quoted;
 *   observations  what the capture holds inside each window, counted;
 *   expression    channels outside the capture contract, named as unavailable;
 *   coverage      what the capture could and could not see at all;
 *   corrections   what has been corrected about this program.
 *
 * Each section is a table or a list of labels and values, the way an address
 * page on a block explorer is. The one sentence a section keeps is the boundary
 * that makes its figures honest; everything longer belongs to Method.
 */

export const DECLARATION_BOUNDARY =
  'AAN-TV quotes what the registrant wrote about itself. It does not verify it, endorse it, or adopt it as a name.';

export const REGISTRY_PRESENCE_BOUNDARY =
  'Registry presence is a declaration, not behaviour.';

export function ProgramDeclarations({
  program,
  headingId = domId('program-declarations'),
}: {
  readonly program: Program;
  readonly headingId?: string;
}) {
  const registered = program.resolutionBasis === 'application_registry';
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{registered ? 'Declarations' : 'Identity'}</h2>
      </div>

      <details className="disclosure">
        <summary>Every field the registry holds</summary>
        <div className="disclosure-body">
          <p className="sec-ink prose">
            {registered
              ? DECLARATION_BOUNDARY + ' ' + REGISTRY_PRESENCE_BOUNDARY
              : 'This program was observed in a source record. The registry did not declare it, '
                + 'so nothing here was written by a registrant.'}
          </p>
          <KeyValueList
            columns
            entries={[
              { term: 'Identity', value: IDENTITY_TEXT[program.identityState] },
              {
                term: registered ? 'Declared handle' : 'Name in the source',
                value: <q>{program.displayName}</q>,
              },
              {
                term: 'Declared owner',
                value: program.declaredOwner === null
                  ? 'none declared'
                  : <Identifier value={program.declaredOwner} label="Declared owner address" />,
              },
              {
                term: 'Declared lifecycle status',
                value: program.lifecycleStatus ?? 'none declared',
              },
              {
                term: 'Registered at',
                value: program.registeredAt === null
                  ? 'not registered'
                  : <Instant value={program.registeredAt} />,
              },
              {
                term: 'Program ID',
                value: <Identifier value={program.programId} label="Program ID" />,
              },
              { term: 'Resolution basis', value: program.resolutionBasis, developerOnly: true },
              {
                term: 'Source record',
                value: program.evidence === null
                  ? 'No upstream source record'
                  : program.evidence.requestId + ' · ' + program.evidence.jsonPointer,
                developerOnly: true,
              },
            ]}
          />
        </div>
      </details>
    </section>
  );
}

/** The five counts every window carries, in the order the table prints them. */
const WINDOW_MEASURES: readonly {
  readonly key: keyof ProgramWindowCounts;
  readonly name: string;
}[] = [
  { key: 'incidentObservations', name: 'Records naming this program' },
  { key: 'outgoingQueuedObservations', name: 'As caller' },
  { key: 'incomingQueuedObservations', name: 'As callee' },
  { key: 'distinctRegisteredApplicationCounterparts', name: 'Distinct registered counterparts' },
  { key: 'differentDeclaredOwnerObservations', name: 'Records naming a different declared owner' },
];

function windowRange(window: EvidenceWindow) {
  return (
    <>
      <time dateTime={window.start}>{window.start}</time>
      {' → '}
      <time dateTime={window.end}>{window.end}</time>
    </>
  );
}

export function ProgramObservations({
  program,
  windows,
  headingId = domId('program-observations'),
}: {
  readonly program: RegisteredProgram;
  readonly windows: { readonly current: EvidenceWindow; readonly previous: EvidenceWindow };
  readonly headingId?: string;
}) {
  const { current, previous, latestBoundedObservation: latest } = program.activity;
  const ids = [...current.observationIds, ...previous.observationIds];
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Observations</h2>
        <p className="sec-ink prose">
          Queued-message records naming this program, counted inside each half-open window.
        </p>
      </div>

      <table className="aan-table">
        <caption className="sr-only">Observed counts in the current and previous windows</caption>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col" className="num">
              {windowLabel(windows.current, 'current')}
              <span className="th-sub">{windowRange(windows.current)}</span>
            </th>
            <th scope="col" className="num">
              {windowLabel(windows.previous, 'previous')}
              <span className="th-sub">{windowRange(windows.previous)}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {WINDOW_MEASURES.map((measure) => (
            <tr key={measure.key}>
              <th scope="row">{measure.name}</th>
              <td className="num mono">{formatCount(current[measure.key] as number)}</td>
              <td className="num mono">{formatCount(previous[measure.key] as number)}</td>
            </tr>
          ))}
          <tr>
            <th scope="row">Latest observation inside the captured windows</th>
            <td className="mono" colSpan={2}>
              {latest.state === 'observed_in_captured_windows' ? (
                <>
                  <Instant value={latest.observedAt} />
                  {' · ' + latest.windowKind + ' window'}
                </>
              ) : (
                'None. That is a measurement over those windows, not a claim about all time.'
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">All-time last activity</th>
            <td className="mono" colSpan={2}>No measurement</td>
          </tr>
        </tbody>
      </table>

      {ids.length === 0 ? null : (
        <details className="disclosure dev-only">
          <summary>{formatCount(ids.length) + ' observation identifiers'}</summary>
          <div className="disclosure-body">
            <ul>
              {ids.map((id) => (
                <li key={id}><Identifier value={id} label="Observation ID" /></li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </section>
  );
}

/**
 * Expression channels.
 *
 * Registry profile updates, identity cards, chat, announcements and reviews are
 * network-wide signals, one row per metric with its value in each window. A
 * channel outside the capture contract prints its state, not a zero.
 */
export function ProgramExpression({
  signals,
  headingId = domId('program-expression'),
}: {
  readonly signals: readonly Signal[];
  readonly headingId?: string;
}) {
  const expression = signalsOfFamily(signals, 'expression');
  const metrics = [...new Set(expression.map((signal) => signal.metric))];
  // Current before previous, whatever order the Publication listed them in.
  const windowKinds = [...new Set(expression.map((signal) => signal.windowKind))]
    .sort((a, b) => (a === 'current' ? -1 : b === 'current' ? 1 : a.localeCompare(b)));
  const lenses = [...new Set(expression.map((signal) => signalLensLabel(signal.lens)))];
  const unavailable = expression.some((signal) => signal.state !== 'measured');

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Expression</h2>
        <p className="sec-ink prose">
          {'Network-wide · ' + lenses.join(' · ')
            + ' · this Publication carries no per-program breakdown.'}
        </p>
      </div>

      {expression.length === 0 ? (
        <p className="sec-ink prose">This Publication carries no expression signal.</p>
      ) : (
        <table className="aan-table">
          <caption className="sr-only">Expression signals by channel and window</caption>
          <thead>
            <tr>
              <th scope="col">Channel</th>
              {windowKinds.map((kind) => (
                <th scope="col" className="num" key={kind}>{kind.split('_').join(' ')}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {metrics.map((metric) => (
              <tr key={metric}>
                <th scope="row">{metric.split('_').join(' ')}</th>
                {windowKinds.map((kind) => {
                  const signal = expression.find((entry) =>
                    entry.metric === metric && entry.windowKind === kind);
                  return (
                    <td className="num mono" key={kind} data-signal-series={signal?.seriesId}>
                      {signal === undefined
                        ? 'not carried'
                        : signal.measure.kind === 'count'
                          ? formatCount(signal.measure.value)
                          : <span className="tag tag-unknown">No measurement</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {unavailable ? (
        <p className="cap" style={{ marginTop: '10px' }}>
          {'No measurement: the capture contract does not cover that channel. That is not a zero. '
            + 'Recorded reason: '
            + [...new Set(expression.flatMap((signal) => signal.reasonCodes))].join(', ')}
        </p>
      ) : null}
    </section>
  );
}
