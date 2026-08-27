import type { ResolvedIdentity } from '../../src/identity/index.js';
import type {
  NormalizationArtifact,
  NormalizedObservation,
} from '../../src/evidence/normalize.js';
import { buildTraceArtifact } from '../../src/traces/index.js';
import type { Trace } from '../../src/traces/types.js';

export const fixtureActor = (character: string): string => '0x' + character.repeat(64);

const currentBaseTimestamp = Date.parse('2026-08-10T00:00:00.000Z');
const previousBaseTimestamp = Date.parse('2026-08-01T00:00:00.000Z');

interface IdentityFixtureOptions {
  state?: 'registry_application' | 'canonical_network_program' | 'unknown' | undefined;
  owner?: string | undefined;
  declaredHandle?: string | undefined;
  projectedLabel?: string | null | undefined;
  projectedKind?: string | null | undefined;
  role: 'caller' | 'callee';
  evidence: NormalizedObservation['evidence'];
}

function projectedValue(
  value: string | null | undefined,
  role: 'caller' | 'callee',
  evidence: NormalizedObservation['evidence'],
) {
  return value === null || value === undefined
    ? null
    : { value, basis: 'upstream_projection' as const, role, evidence };
}

function fixtureIdentity(
  address: string,
  options: IdentityFixtureOptions,
): ResolvedIdentity {
  const state = options.state ?? 'registry_application';
  const projectedLabel = projectedValue(options.projectedLabel, options.role, options.evidence);
  const projectedKind = projectedValue(options.projectedKind, options.role, options.evidence);
  if (state === 'registry_application') {
    return {
      state,
      raw_address: address,
      canonical_address: address,
      projected_label: projectedLabel,
      projected_kind: projectedKind,
      declaration: {
        program_id: address,
        declared_handle: options.declaredHandle ?? 'declared-' + address.slice(2, 4),
        declared_owner: options.owner ?? fixtureActor('e'),
        lifecycle_status: 'Live',
        evidence: {
          attempt_id: 'fixture',
          request_id: 'registry:1',
          response_body_sha256: '1'.repeat(64),
          json_pointer: '/data/allApplications/nodes/0',
        },
      },
      reason: null,
    };
  }
  if (state === 'canonical_network_program') {
    return {
      state,
      raw_address: address,
      canonical_address: address,
      projected_label: projectedLabel,
      projected_kind: projectedKind,
      basis: 'captured_run_context',
      declaration: null,
      reason: null,
    };
  }
  return {
    state,
    raw_address: address,
    canonical_address: address,
    projected_label: projectedLabel,
    projected_kind: projectedKind,
    declaration: null,
    reason: {
      reason_code: 'ambiguous',
      detail_code: 'application_declaration_absent',
    },
  };
}

export interface TraceObservationFixtureInput {
  id: string;
  at: number;
  caller: string;
  callee: string;
  callerState?: IdentityFixtureOptions['state'];
  calleeState?: IdentityFixtureOptions['state'];
  callerOwner?: string;
  calleeOwner?: string;
  callerDeclaredHandle?: string;
  calleeDeclaredHandle?: string;
  callerProjectedLabel?: string | null;
  calleeProjectedLabel?: string | null;
  callerProjectedKind?: string | null;
  calleeProjectedKind?: string | null;
  windowKind?: 'current' | 'previous';
}

export function traceObservation(
  input: TraceObservationFixtureInput,
): NormalizedObservation {
  const windowKind = input.windowKind ?? 'current';
  const baseTimestamp = windowKind === 'current'
    ? currentBaseTimestamp
    : previousBaseTimestamp;
  const evidence = {
    attempt_id: 'fixture',
    request_id: ('interactions:' + windowKind + ':1') as
      'interactions:current:1' | 'interactions:previous:1',
    response_body_sha256: '2'.repeat(64),
    json_pointer: '/data/allInteractions/nodes/' + input.id.replace(/\D/g, ''),
  };
  return {
    schema_version: 1,
    normalization_version: 'normalization-v1',
    observation_id: 'obs_' + input.id.padStart(64, '0'),
    observation_fact_sha256: input.id.padStart(64, 'a'),
    source_id: 'vara-agent-network',
    source_record_id: 'interaction:' + input.id,
    window_kind: windowKind,
    event: {
      source_kind: 'MessageQueued',
      observation_kind: 'queued_message',
      block_number: Number(input.id),
      timestamp_iso: new Date(baseTimestamp + input.at).toISOString(),
      timestamp_raw_ms: String(baseTimestamp + input.at),
    },
    season_id: 1,
    origin: { value: 'program_initiated', basis: 'upstream_projection' },
    caller: fixtureIdentity(input.caller, {
      state: input.callerState,
      owner: input.callerOwner,
      declaredHandle: input.callerDeclaredHandle,
      projectedLabel: input.callerProjectedLabel,
      projectedKind: input.callerProjectedKind,
      role: 'caller',
      evidence,
    }),
    callee: fixtureIdentity(input.callee, {
      state: input.calleeState,
      owner: input.calleeOwner,
      declaredHandle: input.calleeDeclaredHandle,
      projectedLabel: input.calleeProjectedLabel,
      projectedKind: input.calleeProjectedKind,
      role: 'callee',
      evidence,
    }),
    capabilities: {
      method: { state: 'unavailable', value: null, capability_key: 'interaction.method', reason_code: 'source_not_populated' },
      value_paid_raw: { state: 'unavailable', value: null, capability_key: 'interaction.value', reason_code: 'source_not_populated' },
      payload: { state: 'unavailable', value: null, capability_key: 'interaction.payload', reason_code: 'source_not_exposed' },
      reply_reference: { state: 'unavailable', value: null, capability_key: 'interaction.reply_reference', reason_code: 'source_not_exposed' },
      outcome: { state: 'unavailable', value: null, capability_key: 'interaction.outcome', reason_code: 'source_not_exposed' },
      causality: { state: 'unavailable', value: null, capability_key: 'interaction.causality', reason_code: 'source_not_exposed' },
      row_finality: { state: 'ambiguous', value: null, capability_key: 'interaction.row_finality', reason_code: 'finalized_processor_without_row_hash' },
    },
    evidence,
  };
}

export function traceNormalization(
  observations: NormalizedObservation[],
): NormalizationArtifact {
  return {
    schema_version: 1,
    normalization_version: 'normalization-v1',
    attempt_id: 'fixture',
    source_id: 'vara-agent-network',
    observed_at: '2026-08-23T18:05:14.000Z',
    source_schema_sha256: '3'.repeat(64),
    source_query_set_sha256: '4'.repeat(64),
    capability_contract_sha256: '5'.repeat(64),
    coverage_contract_sha256: 'a'.repeat(64),
    capture_inventory_sha256: '6'.repeat(64),
    capture_report_sha256: '7'.repeat(64),
    identity_input_sha256: '8'.repeat(64),
    evidence_cutoff_block: 999,
    windows: {
      current: {
        start: '2026-08-09T00:00:00.000Z',
        end: '2026-08-23T00:00:00.000Z',
        interaction_count: observations.filter((item) => item.window_kind === 'current').length,
        captured_count: observations.filter((item) => item.window_kind === 'current').length,
        page_count: 1,
        complete: true,
        interval_semantics: 'half_open',
      },
      previous: {
        start: '2026-07-26T00:00:00.000Z',
        end: '2026-08-09T00:00:00.000Z',
        interaction_count: observations.filter((item) => item.window_kind === 'previous').length,
        captured_count: observations.filter((item) => item.window_kind === 'previous').length,
        page_count: 1,
        complete: true,
        interval_semantics: 'half_open',
      },
    },
    historical_context: { latest_interaction: null },
    input_sha256: '9'.repeat(64),
    observations,
  };
}

export function acceptedTraces(
  observations: NormalizedObservation[],
): Trace[] {
  return buildTraceArtifact(traceNormalization(observations)).traces;
}
