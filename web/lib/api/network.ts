import type { EvidenceWindow, WindowKind } from './model.ts';
import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asNullableString,
  asObject,
  asSha256,
  asString,
  asStringArray,
  field,
} from './narrow.ts';
import { parseRawLocator, WINDOW_KINDS, type Page, type RawLocator } from './observation.ts';

/**
 * The complete captured registered network, and one registered application
 * inside it.
 *
 * Every registered application the capture saw appears here, including the ones
 * with no Observation in either window. Registry presence is a declaration, not
 * behaviour: an application that declared itself and was never observed is a
 * complete, honest row, and it is never dropped to make the list look busier.
 */

/** One window's counts for one registered application. */
export type AgentWindowCounts = {
  readonly windowKind: WindowKind;
  readonly outgoingQueuedObservations: number;
  readonly incomingQueuedObservations: number;
  readonly incidentObservations: number;
  readonly distinctRegisteredApplicationCounterparts: number;
  readonly differentDeclaredOwnerObservations: number;
  readonly observationIds: readonly string[];
};

/** The most recent Observation inside the captured windows, or none. */
export type LatestBoundedObservation =
  | {
    readonly state: 'observed_in_captured_windows';
    readonly observationId: string;
    readonly observedAt: string;
    readonly windowKind: WindowKind;
  }
  | { readonly state: 'none_in_captured_windows' };

/**
 * All-time last activity is deliberately unavailable per application. The
 * capture is bounded to two windows, so there is no per-application history to
 * report and none is invented.
 */
export type AllTimeLastObserved = {
  readonly state: string;
  readonly reasonCode: string;
};

export type AgentRow = {
  readonly programId: string;
  readonly declaredHandle: string;
  readonly declaredOwner: string;
  readonly lifecycleStatus: string;
  readonly declarationEvidenceRef: string;
  readonly current: AgentWindowCounts;
  readonly previous: AgentWindowCounts;
  readonly latestBoundedObservation: LatestBoundedObservation;
  readonly allTimeLastObserved: AllTimeLastObserved;
};

/**
 * One global historical marker the source projected. It is explicitly outside
 * the counted windows and explicitly not eligible for counting or clustering,
 * and it says so in its own record rather than in a footnote.
 */
export type HistoricalLatestInteraction =
  | {
    readonly state: 'available';
    readonly scope: string;
    readonly basis: string;
    readonly observedAt: string;
    readonly sourceRecordId: string;
    readonly matchingObservationId: string | null;
    readonly eligibleForCounts: false;
    readonly eligibleForClustering: false;
  }
  | {
    readonly state: 'unavailable';
    readonly scope: string;
    readonly basis: string;
    readonly reasonCode: string;
  };

export type NetworkSnapshot = {
  readonly sourceId: string;
  readonly attemptId: string;
  readonly evidenceObservedAt: string;
  readonly evidenceCutoffBlock: number;
  readonly registeredApplicationCount: number;
  readonly observationMethodVersion: string;
  readonly windows: {
    readonly current: EvidenceWindow;
    readonly previous: EvidenceWindow;
  };
  readonly historicalLatestInteraction: HistoricalLatestInteraction;
  readonly agents: readonly AgentRow[];
  readonly digests: readonly { readonly name: string; readonly sha256: string }[];
};

function parseWindowCounts(value: unknown, path: string): AgentWindowCounts {
  const source = asObject(value, path);
  return {
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    outgoingQueuedObservations: asInteger(
      field(source, 'outgoing_queued_observations', path),
      path + '.outgoing_queued_observations',
    ),
    incomingQueuedObservations: asInteger(
      field(source, 'incoming_queued_observations', path),
      path + '.incoming_queued_observations',
    ),
    incidentObservations: asInteger(
      field(source, 'incident_observations', path),
      path + '.incident_observations',
    ),
    distinctRegisteredApplicationCounterparts: asInteger(
      field(source, 'distinct_registered_application_counterparts', path),
      path + '.distinct_registered_application_counterparts',
    ),
    differentDeclaredOwnerObservations: asInteger(
      field(source, 'different_declared_owner_observations', path),
      path + '.different_declared_owner_observations',
    ),
    observationIds: asStringArray(
      field(source, 'observation_ids', path),
      path + '.observation_ids',
    ),
  };
}

function parseLatestBounded(value: unknown, path: string): LatestBoundedObservation {
  const source = asObject(value, path);
  const state = asLiteral(
    field(source, 'state', path),
    ['observed_in_captured_windows', 'none_in_captured_windows'] as const,
    path + '.state',
  );
  if (state === 'none_in_captured_windows') return { state };
  return {
    state,
    observationId: asString(field(source, 'observation_id', path), path + '.observation_id'),
    observedAt: asEvidenceTimestamp(field(source, 'observed_at', path), path + '.observed_at'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
  };
}

function parseAllTimeLastObserved(value: unknown, path: string): AllTimeLastObserved {
  const source = asObject(value, path);
  return {
    state: asString(field(source, 'state', path), path + '.state'),
    reasonCode: asString(field(source, 'reason_code', path), path + '.reason_code'),
  };
}

export function parseAgentRow(value: unknown, path: string): AgentRow {
  const source = asObject(value, path);
  return {
    programId: asString(field(source, 'program_id', path), path + '.program_id'),
    declaredHandle: asString(field(source, 'declared_handle', path), path + '.declared_handle'),
    declaredOwner: asString(field(source, 'declared_owner', path), path + '.declared_owner'),
    lifecycleStatus: asString(field(source, 'lifecycle_status', path), path + '.lifecycle_status'),
    declarationEvidenceRef: asString(
      field(source, 'declaration_evidence_ref', path),
      path + '.declaration_evidence_ref',
    ),
    current: parseWindowCounts(field(source, 'current', path), path + '.current'),
    previous: parseWindowCounts(field(source, 'previous', path), path + '.previous'),
    latestBoundedObservation: parseLatestBounded(
      field(source, 'latest_bounded_observation', path),
      path + '.latest_bounded_observation',
    ),
    allTimeLastObserved: parseAllTimeLastObserved(
      field(source, 'all_time_last_observed', path),
      path + '.all_time_last_observed',
    ),
  };
}

function parseEvidenceWindow(value: unknown, path: string): EvidenceWindow {
  const source = asObject(value, path);
  return {
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    start: asEvidenceTimestamp(field(source, 'start', path), path + '.start'),
    end: asEvidenceTimestamp(field(source, 'end', path), path + '.end'),
    durationMs: asInteger(field(source, 'duration_ms', path), path + '.duration_ms'),
    intervalSemantics: asString(
      field(source, 'interval_semantics', path),
      path + '.interval_semantics',
    ),
  };
}

function parseHistorical(value: unknown, path: string): HistoricalLatestInteraction {
  const source = asObject(value, path);
  const state = asLiteral(
    field(source, 'state', path),
    ['available', 'unavailable'] as const,
    path + '.state',
  );
  const scope = asString(field(source, 'scope', path), path + '.scope');
  const basis = asString(field(source, 'basis', path), path + '.basis');
  if (state === 'unavailable') {
    return {
      state,
      scope,
      basis,
      reasonCode: asString(field(source, 'reason_code', path), path + '.reason_code'),
    };
  }
  return {
    state,
    scope,
    basis,
    observedAt: asEvidenceTimestamp(field(source, 'observed_at', path), path + '.observed_at'),
    sourceRecordId: asString(field(source, 'source_record_id', path), path + '.source_record_id'),
    matchingObservationId: asNullableString(
      field(source, 'matching_observation_id', path),
      path + '.matching_observation_id',
    ),
    eligibleForCounts: false,
    eligibleForClustering: false,
  };
}

/**
 * Digests of the inputs the snapshot was built from. They are listed rather
 * than summarised so a reader can compare them with the input pack directly.
 */
const SNAPSHOT_DIGEST_FIELDS: readonly { readonly field: string; readonly name: string }[] = [
  { field: 'capability_contract_sha256', name: 'Capability contract' },
  { field: 'coverage_contract_sha256', name: 'Coverage contract' },
  { field: 'identity_input_sha256', name: 'Identity input' },
  { field: 'method_config_sha256', name: 'Method configuration' },
  { field: 'normalization_input_sha256', name: 'Normalization input' },
  { field: 'observation_input_sha256', name: 'Observation input' },
  { field: 'semantic_sha256', name: 'Network snapshot semantics' },
  { field: 'signals_semantic_sha256', name: 'Signal semantics' },
];

/** `data` of `GET /v1/network`. */
export function parseNetworkSnapshot(value: unknown, path = 'response.data'): NetworkSnapshot {
  const source = asObject(value, path);
  const windows = asObject(field(source, 'windows', path), path + '.windows');
  const historical = asObject(
    field(source, 'historical_context', path),
    path + '.historical_context',
  );
  return {
    sourceId: asString(field(source, 'source_id', path), path + '.source_id'),
    attemptId: asString(field(source, 'attempt_id', path), path + '.attempt_id'),
    evidenceObservedAt: asEvidenceTimestamp(
      field(source, 'evidence_observed_at', path),
      path + '.evidence_observed_at',
    ),
    evidenceCutoffBlock: asInteger(
      field(source, 'evidence_cutoff_block', path),
      path + '.evidence_cutoff_block',
    ),
    registeredApplicationCount: asInteger(
      field(source, 'registered_application_count', path),
      path + '.registered_application_count',
    ),
    observationMethodVersion: asString(
      field(source, 'observation_method_version', path),
      path + '.observation_method_version',
    ),
    windows: {
      current: parseEvidenceWindow(
        field(windows, 'current', path + '.windows'),
        path + '.windows.current',
      ),
      previous: parseEvidenceWindow(
        field(windows, 'previous', path + '.windows'),
        path + '.windows.previous',
      ),
    },
    historicalLatestInteraction: parseHistorical(
      field(historical, 'latest_interaction', path + '.historical_context'),
      path + '.historical_context.latest_interaction',
    ),
    agents: asArray(field(source, 'agents', path), path + '.agents').map((entry, index) =>
      parseAgentRow(entry, path + '.agents[' + String(index) + ']')),
    digests: SNAPSHOT_DIGEST_FIELDS.filter((entry) =>
      Object.prototype.hasOwnProperty.call(source, entry.field)).map((entry) => ({
      name: entry.name,
      sha256: asSha256(source[entry.field], path + '.' + entry.field),
    })),
  };
}

/** `data` of `GET /v1/agents`. */
export function parseAgentPage(value: unknown, path = 'response.data'): Page<AgentRow> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseAgentRow(entry, path + '.items[' + String(index) + ']')),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

/** `data` of `GET /v1/agents/{programId}`. */
export function parseAgentDossier(value: unknown, path = 'response.data'): AgentRow {
  return parseAgentRow(value, path);
}

/**
 * Observations the row itself accounts for, in one window.
 *
 * Outgoing and incoming are counted separately by the Method and are added here
 * only to say how many Observation records name this application at all. That
 * is a record count, not a measure of anything the application achieved.
 */
export function windowObservationCount(counts: AgentWindowCounts): number {
  return counts.incidentObservations;
}

/** True when the captured windows hold no Observation naming this application. */
export function hasNoObservations(agent: AgentRow): boolean {
  return agent.current.incidentObservations === 0 && agent.previous.incidentObservations === 0;
}

export type { RawLocator };
export { parseRawLocator };
