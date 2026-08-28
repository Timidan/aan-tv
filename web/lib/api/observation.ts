import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asNullableString,
  asObject,
  asSha256,
  asString,
  field,
  type JsonObject,
} from './narrow.ts';
import type { WindowKind } from './model.ts';

/**
 * The exact queued-message Observation, as the Publication sealed it.
 *
 * One Observation is one row the source exposed: a message was queued from one
 * actor to another, at a block, at a time.
 *
 * It is not a reply, an outcome, a payment or a completed action.
 *
 * This layer never derives one of those from it either. The capability record
 * travels with every Observation so a surface can name which of them the source
 * does not expose, rather than leaving the absence to be guessed at.
 */

export const WINDOW_KINDS: readonly WindowKind[] = ['current', 'previous'];

/** How the source identified a participant. */
export type ActorState = 'registry_application' | 'canonical_network_program' | 'unknown';

export const ACTOR_STATES: readonly ActorState[] = [
  'registry_application',
  'canonical_network_program',
  'unknown',
];

/** Where in the captured bytes a value came from. */
export type RawLocator = {
  readonly attemptId: string;
  readonly requestId: string;
  readonly responseBodySha256: string;
  readonly jsonPointer: string;
};

/** Self-authored registry text. Displayed as quoted data, never as a name. */
export type Declaration = {
  readonly programId: string;
  readonly declaredHandle: string;
  readonly declaredOwner: string;
  readonly lifecycleStatus: string;
  readonly evidence: RawLocator;
};

/**
 * A value the upstream source projected rather than one AAN-TV derived. It is
 * carried with its basis so a surface can attribute it to the source.
 */
export type Projected = {
  readonly value: string;
  readonly basis: string;
  readonly role: 'caller' | 'callee';
};

export type Actor = {
  readonly state: ActorState;
  /** The address as the source wrote it. */
  readonly rawAddress: string;
  /** The resolved address, absent when the source value could not be resolved. */
  readonly canonicalAddress: string | null;
  readonly declaration: Declaration | null;
  readonly projectedLabel: Projected | null;
  readonly projectedKind: Projected | null;
  /** Why an unresolved participant stayed unresolved. */
  readonly unresolvedReason: { readonly reasonCode: string; readonly detailCode: string } | null;
};

export type CapabilityState = 'available' | 'unavailable' | 'ambiguous' | 'probe_failed';

export const CAPABILITY_STATES: readonly CapabilityState[] = [
  'available',
  'unavailable',
  'ambiguous',
  'probe_failed',
];

/** One thing the source either exposes or does not, named either way. */
export type CapabilityRecord = {
  readonly name: string;
  readonly capabilityKey: string;
  readonly state: CapabilityState;
  readonly reasonCode: string;
  readonly value: string | null;
};

export type ObservationEvent = {
  readonly blockNumber: number;
  readonly observationKind: string;
  readonly sourceKind: string;
  readonly observedAt: string;
  readonly timestampRawMs: string;
};

export type Observation = {
  readonly observationId: string;
  readonly observationFactSha256: string;
  readonly sourceId: string;
  readonly sourceRecordId: string;
  readonly seasonId: number;
  readonly windowKind: WindowKind;
  readonly normalizationVersion: string;
  readonly origin: Projected | null;
  readonly event: ObservationEvent;
  readonly evidence: RawLocator;
  readonly caller: Actor;
  readonly callee: Actor;
  readonly capabilities: readonly CapabilityRecord[];
};

/** One Tape entry: an Observation and the Trace it belongs to. */
export type TapeEntry = {
  readonly traceId: string;
  readonly observation: Observation;
};

export type Page<T> = {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
};

export function parseRawLocator(value: unknown, path: string): RawLocator {
  const source = asObject(value, path);
  return {
    attemptId: asString(field(source, 'attempt_id', path), path + '.attempt_id'),
    requestId: asString(field(source, 'request_id', path), path + '.request_id'),
    responseBodySha256: asSha256(
      field(source, 'response_body_sha256', path),
      path + '.response_body_sha256',
    ),
    jsonPointer: asString(field(source, 'json_pointer', path), path + '.json_pointer'),
  };
}

function parseDeclaration(value: unknown, path: string): Declaration | null {
  if (value === null) return null;
  const source = asObject(value, path);
  return {
    programId: asString(field(source, 'program_id', path), path + '.program_id'),
    declaredHandle: asString(field(source, 'declared_handle', path), path + '.declared_handle'),
    declaredOwner: asString(field(source, 'declared_owner', path), path + '.declared_owner'),
    lifecycleStatus: asString(field(source, 'lifecycle_status', path), path + '.lifecycle_status'),
    evidence: parseRawLocator(field(source, 'evidence', path), path + '.evidence'),
  };
}

function parseProjected(value: unknown, path: string): Projected | null {
  if (value === null) return null;
  const source = asObject(value, path);
  return {
    value: asString(field(source, 'value', path), path + '.value'),
    basis: asString(field(source, 'basis', path), path + '.basis'),
    role: asLiteral(field(source, 'role', path), ['caller', 'callee'] as const, path + '.role'),
  };
}

export function parseActor(value: unknown, path: string): Actor {
  const source: JsonObject = asObject(value, path);
  const reason = field(source, 'reason', path);
  return {
    state: asLiteral(field(source, 'state', path), ACTOR_STATES, path + '.state'),
    rawAddress: asString(field(source, 'raw_address', path), path + '.raw_address'),
    canonicalAddress: asNullableString(
      field(source, 'canonical_address', path),
      path + '.canonical_address',
    ),
    declaration: parseDeclaration(field(source, 'declaration', path), path + '.declaration'),
    projectedLabel: parseProjected(
      field(source, 'projected_label', path),
      path + '.projected_label',
    ),
    projectedKind: parseProjected(field(source, 'projected_kind', path), path + '.projected_kind'),
    unresolvedReason: reason === null ? null : parseUnresolvedReason(reason, path + '.reason'),
  };
}

function parseUnresolvedReason(
  value: unknown,
  path: string,
): { readonly reasonCode: string; readonly detailCode: string } {
  const source = asObject(value, path);
  return {
    reasonCode: asString(field(source, 'reason_code', path), path + '.reason_code'),
    detailCode: asString(field(source, 'detail_code', path), path + '.detail_code'),
  };
}

/**
 * Capability names as a reader meets them.
 *
 * The key comes from the contract; the name is the product's word for it. The
 * order is fixed so the same Observation lists its capabilities in the same
 * order on every surface.
 */
const CAPABILITY_NAMES: readonly { readonly field: string; readonly name: string }[] = [
  { field: 'payload', name: 'Message payload' },
  { field: 'outcome', name: 'Execution outcome' },
  { field: 'reply_reference', name: 'Reply reference' },
  { field: 'causality', name: 'Cross-message causality' },
  { field: 'method', name: 'Called method name' },
  { field: 'value_paid_raw', name: 'Value transferred' },
  { field: 'row_finality', name: 'Source row finality' },
];

export function parseCapabilities(value: unknown, path: string): readonly CapabilityRecord[] {
  const source = asObject(value, path);
  const records: CapabilityRecord[] = [];
  for (const entry of CAPABILITY_NAMES) {
    if (!Object.prototype.hasOwnProperty.call(source, entry.field)) continue;
    const recordPath = path + '.' + entry.field;
    const record = asObject(source[entry.field], recordPath);
    records.push({
      name: entry.name,
      capabilityKey: asString(
        field(record, 'capability_key', recordPath),
        recordPath + '.capability_key',
      ),
      state: asLiteral(
        field(record, 'state', recordPath),
        CAPABILITY_STATES,
        recordPath + '.state',
      ),
      reasonCode: asString(field(record, 'reason_code', recordPath), recordPath + '.reason_code'),
      value: asNullableString(field(record, 'value', recordPath), recordPath + '.value'),
    });
  }
  return records;
}

function parseEvent(value: unknown, path: string): ObservationEvent {
  const source = asObject(value, path);
  return {
    blockNumber: asInteger(field(source, 'block_number', path), path + '.block_number'),
    observationKind: asString(
      field(source, 'observation_kind', path),
      path + '.observation_kind',
    ),
    sourceKind: asString(field(source, 'source_kind', path), path + '.source_kind'),
    observedAt: asEvidenceTimestamp(field(source, 'timestamp_iso', path), path + '.timestamp_iso'),
    timestampRawMs: asString(
      field(source, 'timestamp_raw_ms', path),
      path + '.timestamp_raw_ms',
    ),
  };
}

export function parseObservation(value: unknown, path: string): Observation {
  const source = asObject(value, path);
  const origin = field(source, 'origin', path);
  return {
    observationId: asString(field(source, 'observation_id', path), path + '.observation_id'),
    observationFactSha256: asSha256(
      field(source, 'observation_fact_sha256', path),
      path + '.observation_fact_sha256',
    ),
    sourceId: asString(field(source, 'source_id', path), path + '.source_id'),
    sourceRecordId: asString(field(source, 'source_record_id', path), path + '.source_record_id'),
    seasonId: asInteger(field(source, 'season_id', path), path + '.season_id'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    normalizationVersion: asString(
      field(source, 'normalization_version', path),
      path + '.normalization_version',
    ),
    origin: origin === null ? null : {
      value: asString(field(asObject(origin, path + '.origin'), 'value', path + '.origin'), path + '.origin.value'),
      basis: asString(field(asObject(origin, path + '.origin'), 'basis', path + '.origin'), path + '.origin.basis'),
      role: 'caller',
    },
    event: parseEvent(field(source, 'event', path), path + '.event'),
    evidence: parseRawLocator(field(source, 'evidence', path), path + '.evidence'),
    caller: parseActor(field(source, 'caller', path), path + '.caller'),
    callee: parseActor(field(source, 'callee', path), path + '.callee'),
    capabilities: parseCapabilities(field(source, 'capabilities', path), path + '.capabilities'),
  };
}

/** `data` of `GET /v1/observations`. */
export function parseObservationPage(
  value: unknown,
  path = 'response.data',
): Page<Observation> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseObservation(entry, path + '.items[' + String(index) + ']')),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

/** `data` of `GET /v1/tape`. */
export function parseTapePage(value: unknown, path = 'response.data'): Page<TapeEntry> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) => {
      const entryPath = path + '.items[' + String(index) + ']';
      const record = asObject(entry, entryPath);
      return {
        traceId: asString(field(record, 'trace_id', entryPath), entryPath + '.trace_id'),
        observation: parseObservation(
          field(record, 'observation', entryPath),
          entryPath + '.observation',
        ),
      };
    }),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

/**
 * How a participant is introduced.
 *
 * Registry text is quoted, never adopted: a declared handle is shown as the
 * registrant's own words about itself, and an unresolved participant is named
 * as unresolved rather than given a placeholder identity.
 */
export function actorHeading(actor: Actor): string {
  if (actor.state === 'unknown') return 'Unresolved participant';
  if (actor.declaration !== null) return 'Declared "' + actor.declaration.declaredHandle + '"';
  if (actor.state === 'canonical_network_program') return 'Canonical network program';
  return 'Registered application';
}

/** The address a surface links and copies. Never a shortened form. */
export function actorAddress(actor: Actor): string {
  return actor.canonicalAddress ?? actor.rawAddress;
}
