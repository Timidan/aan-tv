import { Identifier } from '@/components/evidence/Identifier.tsx';
import { actorAddress, actorHeading, type Actor, type Observation } from '@/lib/api/observation.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * One queued-message Observation, exactly as the source recorded it.
 *
 * The row states who the source named, when, and in which block, and stops
 * there. It composes no sentence about what the message did, because the
 * capture does not carry that: the capability list beneath it names each thing
 * the source does not expose, with the reason the contract gave.
 *
 * Registry text is quoted, never adopted. A declared handle is shown as the
 * registrant's own words, and an unresolved participant is called unresolved
 * rather than given a stand-in name.
 */
export function ObservationRow({
  observation,
  traceHref,
  agentHref,
}: {
  readonly observation: Observation;
  /** Link to the Trace this Observation belongs to, when the surface knows it. */
  readonly traceHref?: string | undefined;
  /** Builds a link to one participant's dossier, when it has a program ID. */
  readonly agentHref?: ((programId: string) => string) | undefined;
}) {
  return (
    <li className="claim">
      <div className="claim-head">
        <span className="mono">
          <time dateTime={observation.event.observedAt}>{observation.event.observedAt}</time>
        </span>
        <span className="tag">Queued message</span>
        <span className="tag">{observation.windowKind === 'current' ? 'Current window' : 'Previous window'}</span>
        <span className="claim-id dev-only">
          <Identifier value={observation.observationId} label="Observation" head={6} tail={6} />
        </span>
      </div>

      <dl className="kv-columns">
        <div className="kv">
          <dt>From</dt>
          <dd>
            <ActorLine actor={observation.caller} agentHref={agentHref} />
          </dd>
        </div>
        <div className="kv">
          <dt>To</dt>
          <dd>
            <ActorLine actor={observation.callee} agentHref={agentHref} />
          </dd>
        </div>
      </dl>

      <p className="cap">
        {'Block ' + formatCount(observation.event.blockNumber)
          + ' · ' + observation.event.sourceKind}
        {traceHref === undefined ? null : (
          <>
            {' · '}
            <a href={traceHref}>Open the interaction</a>
          </>
        )}
      </p>

      <details className="disclosure">
        <summary>Evidence and limits</summary>
        <div className="disclosure-body">
          <div>
            <span className="cap">What the source does not expose for this record</span>
            <ul className="limits">
              {observation.capabilities.map((capability) => (
                <li key={capability.capabilityKey}>
                  <span className="cap">{capability.name}</span>
                  <span>
                    {capability.state === 'available'
                      ? 'Exposed by the captured source.'
                      : capability.state === 'ambiguous'
                      ? 'The captured source is ambiguous here, so nothing is claimed from it.'
                      : 'Not exposed by the captured source, so nothing is shown in its place.'}
                  </span>
                  <span className="cap dev-only">
                    {capability.capabilityKey + ' · ' + capability.state + ' · '
                      + capability.reasonCode}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="dev-only">
            <span className="cap">Raw source record</span>
            <dl>
              <div className="kv">
                <dt>Observation ID</dt>
                <dd>
                  <Identifier value={observation.observationId} label="Observation ID" />
                </dd>
              </div>
              <div className="kv">
                <dt>Observation fact · SHA-256</dt>
                <dd>
                  <Identifier
                    value={observation.observationFactSha256}
                    label="Observation fact hash"
                    kind="proof"
                  />
                </dd>
              </div>
              <div className="kv">
                <dt>Source record</dt>
                <dd>
                  <Identifier value={observation.sourceRecordId} label="Source record ID" />
                </dd>
              </div>
              <div className="kv">
                <dt>Captured response · SHA-256</dt>
                <dd>
                  <Identifier
                    value={observation.evidence.responseBodySha256}
                    label="Captured response hash"
                    kind="proof"
                  />
                </dd>
              </div>
              <div className="kv">
                <dt>Location in that response</dt>
                <dd>
                  {observation.evidence.requestId + ' ' + observation.evidence.jsonPointer}
                </dd>
              </div>
              <div className="kv">
                <dt>Normalization</dt>
                <dd>{observation.normalizationVersion}</dd>
              </div>
              <div className="kv">
                <dt>Source timestamp, unconverted</dt>
                <dd>{observation.event.timestampRawMs}</dd>
              </div>
            </dl>
          </div>
        </div>
      </details>
    </li>
  );
}

function ActorLine({
  actor,
  agentHref,
}: {
  readonly actor: Actor;
  readonly agentHref?: ((programId: string) => string) | undefined;
}) {
  const address = actorAddress(actor);
  const programId = actor.declaration?.programId;
  const heading = actorHeading(actor);

  return (
    <span className="idline">
      {programId !== undefined && agentHref !== undefined
        ? <a href={agentHref(programId)}>{heading}</a>
        : <span>{heading}</span>}
      <Identifier value={address} label="Program address" />
      {actor.state === 'unknown' ? (
        <span className="tag tag-unknown">Unresolved</span>
      ) : null}
      {actor.unresolvedReason === null ? null : (
        <span className="cap dev-only">
          {actor.unresolvedReason.reasonCode + ' · ' + actor.unresolvedReason.detailCode}
        </span>
      )}
    </span>
  );
}
