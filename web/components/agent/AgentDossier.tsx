import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { MeasureGrid, MeasureTile } from '@/components/evidence/Measure.tsx';
import { SignalTile } from '@/components/home/SignalFamilyPanel.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceWindow } from '@/lib/api/model.ts';
import type { AgentRow, AgentWindowCounts } from '@/lib/api/network.ts';
import { signalLensLabel, signalsOfFamily, type Signal } from '@/lib/api/signals.ts';

/**
 * One registered application.
 *
 * The dossier keeps five things apart, because they are five different kinds of
 * fact:
 *
 *   declarations  what the registrant wrote about itself, quoted;
 *   expression    channels outside the capture contract, named as unavailable;
 *   observations  what the capture holds inside each window, counted;
 *   coverage      what the capture could and could not see at all;
 *   corrections   what has been corrected about this application.
 *
 * Nothing here combines them. A declaration is not activity, an absence of
 * observations is not an absence of activity in the world, and none of it is a
 * statement about how good the application is.
 */

export const DECLARATION_BOUNDARY =
  'Every value in this section was written by the registrant about itself and captured verbatim. AAN-TV quotes it. It does not verify it, endorse it, or adopt it as a name.';

export const REGISTRY_PRESENCE_BOUNDARY =
  'Registry presence is a declaration, not behaviour. An application that declared itself and was never observed is a complete record, not a missing one.';

export function AgentDeclarations({
  agent,
  headingId = domId('agent-declarations'),
}: {
  readonly agent: AgentRow;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Declarations</h2>
        <p className="sec-ink prose">{DECLARATION_BOUNDARY}</p>
      </div>

      <KeyValueList
        columns
        entries={[
          { term: 'Declared handle', value: <q>{agent.declaredHandle}</q> },
          {
            term: 'Declared owner',
            value: <Identifier value={agent.declaredOwner} label="Declared owner address" />,
          },
          { term: 'Declared lifecycle status', value: agent.lifecycleStatus },
          {
            term: 'Program ID',
            value: <Identifier value={agent.programId} label="Program ID" />,
          },
          {
            term: 'Declaration evidence reference',
            value: (
              <Identifier
                value={agent.declarationEvidenceRef}
                label="Declaration evidence reference"
              />
            ),
            developerOnly: true,
          },
        ]}
      />
      <p className="sec-ink prose" style={{ marginTop: '12px' }}>
        {REGISTRY_PRESENCE_BOUNDARY}
      </p>
    </section>
  );
}

export function AgentObservations({
  agent,
  windows,
  headingId = domId('agent-observations'),
}: {
  readonly agent: AgentRow;
  readonly windows: { readonly current: EvidenceWindow; readonly previous: EvidenceWindow };
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Observations</h2>
        <p className="sec-ink prose">
          {'Counted from queued-message records the captured source exposed inside each window. '
            + 'A queued message is an observation of a record, not of a completed action.'}
        </p>
      </div>

      <WindowCounts
        counts={agent.current}
        window={windows.current}
        label="Current 14-day window"
      />
      <WindowCounts
        counts={agent.previous}
        window={windows.previous}
        label="Previous 14-day window"
      />

      <div className="proof-block">
        <span className="cap">Latest observation inside the captured windows</span>
        {agent.latestBoundedObservation.state === 'observed_in_captured_windows'
          ? (
            <p className="mono">
              <time dateTime={agent.latestBoundedObservation.observedAt}>
                {agent.latestBoundedObservation.observedAt}
              </time>
              {' · ' + agent.latestBoundedObservation.windowKind + ' window'}
            </p>
          )
          : (
            <p>
              {'None. The capture holds no queued-message record naming this application inside '
                + 'either window. That is a measurement over those windows, not a claim about '
                + 'all time.'}
            </p>
          )}
      </div>

      <div className="proof-block">
        <span className="cap">All-time last activity</span>
        <p>
          {'No measurement. This Publication captures two bounded windows, so it holds no '
            + 'per-application history outside them and none is inferred.'}
        </p>
        <span className="cap dev-only">
          {agent.allTimeLastObserved.state + ' · ' + agent.allTimeLastObserved.reasonCode}
        </span>
      </div>
    </section>
  );
}

function WindowCounts({
  counts,
  window,
  label,
}: {
  readonly counts: AgentWindowCounts;
  readonly window: EvidenceWindow;
  readonly label: string;
}) {
  return (
    <div className="proof-block">
      <span className="cap">
        {label + ' · '}
        <time dateTime={window.start}>{window.start}</time>
        {' → '}
        <time dateTime={window.end}>{window.end}</time>
        {' (half-open)'}
      </span>
      <MeasureGrid>
        <MeasureTile
          name="Records naming this application"
          value={counts.incidentObservations}
          scope={label}
          note="Each one is a queued-message record with this application as caller or callee."
        />
        <MeasureTile
          name="As caller"
          value={counts.outgoingQueuedObservations}
          scope={label}
        />
        <MeasureTile
          name="As callee"
          value={counts.incomingQueuedObservations}
          scope={label}
        />
        <MeasureTile
          name="Distinct registered counterparts"
          value={counts.distinctRegisteredApplicationCounterparts}
          scope={label}
          note="Other registered applications named alongside this one."
        />
        <MeasureTile
          name="Records naming a different declared owner"
          value={counts.differentDeclaredOwnerObservations}
          scope={label}
          note="Declared owners are self-authored. Two that differ are two declarations that differ."
        />
      </MeasureGrid>
      <p className="cap dev-only" style={{ marginTop: '8px' }}>
        {counts.observationIds.length === 1
          ? '1 observation identifier in this window'
          : String(counts.observationIds.length) + ' observation identifiers in this window'}
      </p>
      {counts.observationIds.length === 0 ? null : (
        <details className="disclosure dev-only">
          <summary>Observation identifiers</summary>
          <div className="disclosure-body">
            <ul>
              {counts.observationIds.map((id) => (
                <li key={id}>
                  <Identifier value={id} label="Observation ID" />
                </li>
              ))}
            </ul>
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Expression channels.
 *
 * These are the ways an application can say something about itself outside the
 * message queue. None of them is inside the capture contract for this
 * Publication, so this section reports the absence and its reason rather than
 * omitting the subject.
 */
export function AgentExpression({
  signals,
  headingId = domId('agent-expression'),
}: {
  readonly signals: readonly Signal[];
  readonly headingId?: string;
}) {
  const expression = signalsOfFamily(signals, 'expression');
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Expression</h2>
        <p className="sec-ink prose">
          {'Registry profile updates, identity cards, chat, announcements and reviews. These are '
            + 'network-wide measurements: this Publication carries no per-application breakdown '
            + 'of them, and none is derived here.'}
        </p>
      </div>

      {expression.length === 0 ? (
        <p className="sec-ink prose">
          This Publication carries no expression signal. Nothing is shown in its place.
        </p>
      ) : (
        <MeasureGrid>
          {expression.map((signal) => (
            <SignalTile key={signal.observationId} signal={signal} scopeLabel="Network-wide" />
          ))}
        </MeasureGrid>
      )}

      <div className="proof-block dev-only">
        <span className="cap">Every expression signal, with its lens</span>
        <dl>
          {expression.map((signal) => (
            <div className="kv" key={signal.observationId}>
              <dt>{signal.metric}</dt>
              <dd>{signalLensLabel(signal.lens) + ' · ' + signal.windowKind}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
