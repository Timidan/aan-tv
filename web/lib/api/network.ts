import {
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asNullableString,
  asObject,
  asSha256,
  asString,
  field,
} from './narrow.ts';
import { parseRawLocator, type RawLocator } from './observation.ts';

/**
 * The network's two registered counts, the one historical marker, and the
 * digests of the snapshot they were taken from.
 *
 * The register itself is read from the Programs collection. This surface
 * carries what is true of the whole: how many programs the registry declared,
 * how many participants it lists, and the latest queued interaction the capture
 * holds anywhere, which is outside both counted windows and says so.
 */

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

export type NetworkCounts = {
  /** Programs the application registry declared. The landing's hero total. */
  readonly registeredProgramCount: number;
  /** Participants the registry lists. A separate fact, never added to the above. */
  readonly registeredParticipantCount: number;
  readonly historicalLatestInteraction: HistoricalLatestInteraction;
  readonly digests: readonly { readonly name: string; readonly sha256: string }[];
};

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
export function parseNetworkCounts(value: unknown, path = 'response.data'): NetworkCounts {
  const source = asObject(value, path);
  const historical = asObject(
    field(source, 'historical_context', path),
    path + '.historical_context',
  );
  return {
    registeredProgramCount: asInteger(
      field(source, 'registered_program_count', path),
      path + '.registered_program_count',
    ),
    registeredParticipantCount: asInteger(
      field(source, 'registered_participant_count', path),
      path + '.registered_participant_count',
    ),
    historicalLatestInteraction: parseHistorical(
      field(historical, 'latest_interaction', path + '.historical_context'),
      path + '.historical_context.latest_interaction',
    ),
    digests: SNAPSHOT_DIGEST_FIELDS.filter((entry) =>
      Object.prototype.hasOwnProperty.call(source, entry.field)).map((entry) => ({
      name: entry.name,
      sha256: asSha256(source[entry.field], path + '.' + entry.field),
    })),
  };
}

export type { RawLocator };
export { parseRawLocator };
