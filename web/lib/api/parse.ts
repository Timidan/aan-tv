import type {
  EvidenceClock,
  EvidenceEnvelope,
  EvidenceWindow,
  LiveMonitorClock,
  Provenance,
  SourceSummary,
  WindowKind,
} from './model.ts';
import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asMonitorTimestamp,
  asNullableInteger,
  asNullablePublicationId,
  asObject,
  asPublicationId,
  asSha256,
  asString,
  asStringArray,
  field,
  type JsonObject,
} from './narrow.ts';

const WINDOW_KINDS: readonly WindowKind[] = ['current', 'previous'];

function parseWindow(value: unknown, path: string): EvidenceWindow {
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

function parseEvidenceClock(value: unknown, path: string): EvidenceClock {
  const source = asObject(value, path);
  asLiteral(field(source, 'clock', path), ['publication'] as const, path + '.clock');
  const windows = asObject(field(source, 'windows', path), path + '.windows');
  return {
    clock: 'publication',
    sourceId: asString(field(source, 'source_id', path), path + '.source_id'),
    attemptId: asString(field(source, 'attempt_id', path), path + '.attempt_id'),
    observedAt: asEvidenceTimestamp(field(source, 'observed_at', path), path + '.observed_at'),
    cutoffBlock: asInteger(field(source, 'cutoff_block', path), path + '.cutoff_block'),
    windows: {
      current: parseWindow(field(windows, 'current', path + '.windows'), path + '.windows.current'),
      previous: parseWindow(
        field(windows, 'previous', path + '.windows'),
        path + '.windows.previous',
      ),
    },
  };
}

function parseSource(value: unknown, path: string): SourceSummary {
  const source = asObject(value, path);
  return {
    captureState: asString(field(source, 'capture_state', path), path + '.capture_state'),
    capabilityContractSha256: asSha256(
      field(source, 'capability_contract_sha256', path),
      path + '.capability_contract_sha256',
    ),
    coverageContractSha256: asSha256(
      field(source, 'coverage_contract_sha256', path),
      path + '.coverage_contract_sha256',
    ),
  };
}

function parseProvenance(value: unknown, path: string): Provenance {
  const source = asObject(value, path);
  const artifacts = asArray(field(source, 'artifacts', path), path + '.artifacts');
  return {
    manifestUrl: asString(field(source, 'manifest_url', path), path + '.manifest_url'),
    artifacts: artifacts.map((entry, index) => {
      const artifactPath = path + '.artifacts[' + String(index) + ']';
      const artifact = asObject(entry, artifactPath);
      return {
        name: asString(field(artifact, 'name', artifactPath), artifactPath + '.name'),
        sha256: asSha256(field(artifact, 'sha256', artifactPath), artifactPath + '.sha256'),
      };
    }),
    inputPackSha256: asSha256(
      field(source, 'input_pack_sha256', path),
      path + '.input_pack_sha256',
    ),
    methodReleaseSha256: asSha256(
      field(source, 'method_release_sha256', path),
      path + '.method_release_sha256',
    ),
  };
}

/**
 * Parse the envelope shared by every evidence route. `parseData` reads the
 * route-specific `data` member.
 */
export function parseEvidenceEnvelope<T>(
  value: unknown,
  parseData: (data: unknown, path: string) => T,
  path = 'response',
): EvidenceEnvelope<T> {
  const source = asObject(value, path);
  return {
    publicationId: asPublicationId(field(source, 'publication_id', path), path + '.publication_id'),
    evidence: parseEvidenceClock(field(source, 'evidence', path), path + '.evidence'),
    source: parseSource(field(source, 'source', path), path + '.source'),
    provenance: parseProvenance(field(source, 'provenance', path), path + '.provenance'),
    data: parseData(field(source, 'data', path), path + '.data'),
  };
}

export function parseLiveMonitorClock(value: unknown, path = 'response'): LiveMonitorClock {
  const source = asObject(value, path);
  asLiteral(field(source, 'clock', path), ['live_monitor'] as const, path + '.clock');
  return {
    clock: 'live_monitor',
    observedAt: asMonitorTimestamp(field(source, 'observed_at', path), path + '.observed_at'),
    attemptId: asString(field(source, 'attempt_id', path), path + '.attempt_id'),
    state: asLiteral(
      field(source, 'state', path),
      ['healthy', 'quiet', 'degraded', 'unavailable'] as const,
      path + '.state',
    ),
    reasonCodes: asStringArray(field(source, 'reason_codes', path), path + '.reason_codes'),
    indexerHead: asNullableInteger(field(source, 'indexer_head', path), path + '.indexer_head'),
    finalizedHead: asNullableInteger(
      field(source, 'finalized_head', path),
      path + '.finalized_head',
    ),
    currentPublicationId: asNullablePublicationId(
      field(source, 'current_publication_id', path),
      path + '.current_publication_id',
    ),
    publicationEvidenceCutoffBlock: asNullableInteger(
      field(source, 'publication_evidence_cutoff_block', path),
      path + '.publication_evidence_cutoff_block',
    ),
  };
}

export type CurrentPublicationPointer = {
  readonly currentPublicationId: string;
  readonly previousPublicationId: string | null;
  readonly promotedAt: string;
  readonly signatureVerified: boolean;
};

export function parseCurrentPublication(
  value: unknown,
  path = 'response',
): CurrentPublicationPointer {
  const source: JsonObject = asObject(value, path);
  const verified = field(source, 'signature_verified', path);
  if (verified !== true) {
    // The contract types this as the literal `true`. Anything else means the
    // read interface did not assert a verified index, and nothing is rendered.
    throw new Error(path + '.signature_verified: expected true');
  }
  return {
    currentPublicationId: asPublicationId(
      field(source, 'current_publication_id', path),
      path + '.current_publication_id',
    ),
    previousPublicationId: asNullablePublicationId(
      field(source, 'previous_publication_id', path),
      path + '.previous_publication_id',
    ),
    promotedAt: asEvidenceTimestamp(field(source, 'promoted_at', path), path + '.promoted_at'),
    signatureVerified: true,
  };
}
