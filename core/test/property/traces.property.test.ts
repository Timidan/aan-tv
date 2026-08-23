import { describe, expect, test } from 'vitest';

import { buildTraceArtifact } from '../../src/traces/index.js';
import type { NormalizationArtifact, NormalizedObservation } from '../../src/evidence/normalize.js';

const actor = (character: string): string => '0x' + character.repeat(64);
const baseTimestamp = Date.parse('2026-08-10T00:00:00.000Z');

function identity(address: string, state: 'registry_application' | 'unknown' = 'registry_application') {
  return state === 'registry_application'
    ? {
        state,
        raw_address: address,
        canonical_address: address,
        projected_label: null,
        projected_kind: null,
        declaration: {
          program_id: address,
          declared_handle: 'declared-' + address.slice(2, 4),
          declared_owner: actor('e'),
          lifecycle_status: 'Live',
          evidence: {
            attempt_id: 'fixture',
            request_id: 'registry:1',
            response_body_sha256: '1'.repeat(64),
            json_pointer: '/data/allApplications/nodes/0',
          },
        },
        reason: null,
      } as const
    : {
        state,
        raw_address: address,
        canonical_address: address,
        projected_label: null,
        projected_kind: null,
        declaration: null,
        reason: {
          reason_code: 'ambiguous',
          detail_code: 'application_declaration_absent',
        },
      } as const;
}

function observation(input: {
  id: string;
  at: number;
  caller: string;
  callee: string;
  callerState?: 'registry_application' | 'unknown';
  calleeState?: 'registry_application' | 'unknown';
  windowKind?: 'current' | 'previous';
}): NormalizedObservation {
  const windowKind = input.windowKind ?? 'current';
  const raw = {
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
    caller: identity(input.caller, input.callerState),
    callee: identity(input.callee, input.calleeState),
    capabilities: {
      method: { state: 'unavailable', value: null, capability_key: 'interaction.method', reason_code: 'source_not_populated' },
      value_paid_raw: { state: 'unavailable', value: null, capability_key: 'interaction.value', reason_code: 'source_not_populated' },
      payload: { state: 'unavailable', value: null, capability_key: 'interaction.payload', reason_code: 'source_not_exposed' },
      reply_reference: { state: 'unavailable', value: null, capability_key: 'interaction.reply_reference', reason_code: 'source_not_exposed' },
      outcome: { state: 'unavailable', value: null, capability_key: 'interaction.outcome', reason_code: 'source_not_exposed' },
      causality: { state: 'unavailable', value: null, capability_key: 'interaction.causality', reason_code: 'source_not_exposed' },
      row_finality: { state: 'ambiguous', value: null, capability_key: 'interaction.row_finality', reason_code: 'finalized_processor_without_row_hash' },
    },
    evidence: raw,
  };
}

function normalization(observations: NormalizedObservation[]): NormalizationArtifact {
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

describe('trace construction properties', () => {
  test('shuffling and duplicating inputs cannot change the semantic artifact hash', () => {
    const a = actor('a');
    const b = actor('b');
    const c = actor('c');
    const rows = [
      observation({ id: '1', at: 1_000, caller: a, callee: b }),
      observation({ id: '2', at: 61_000, caller: a, callee: c }),
      observation({ id: '3', at: 121_000, caller: c, callee: a }),
    ];
    const expected = buildTraceArtifact(normalization(rows));

    for (const permutation of [
      [rows[2]!, rows[0]!, rows[1]!],
      [rows[1]!, rows[1]!, rows[0]!, rows[2]!, rows[0]!],
    ]) {
      expect(buildTraceArtifact(normalization(permutation)).semantic_sha256)
        .toBe(expected.semantic_sha256);
    }
  });

  test('preserves fan-out and cycles without creating verified or causal edges', () => {
    const a = actor('a');
    const b = actor('b');
    const c = actor('c');
    const artifact = buildTraceArtifact(normalization([
      observation({ id: '1', at: 1_000, caller: a, callee: b }),
      observation({ id: '2', at: 61_000, caller: a, callee: c }),
      observation({ id: '3', at: 121_000, caller: c, callee: a }),
    ]));

    expect(artifact.traces).toHaveLength(1);
    expect(artifact.traces[0]).toMatchObject({
      kind: 'context_cluster',
      observation_count: 3,
      context_method: {
        rule_id: 'shared-registered-program-time-v1',
        max_adjacent_gap_ms: 300_000,
        max_cluster_span_ms: 900_000,
        max_observations: 50,
      },
    });
    expect(artifact.traces[0]!.edges.filter((edge) => edge.edge_class === 'observed'))
      .toHaveLength(6);
    expect(artifact.traces[0]!.edges.filter((edge) => edge.edge_class === 'context'))
      .toHaveLength(2);
    expect(artifact.traces[0]!.edges.some((edge) => edge.edge_class === 'verified'))
      .toBe(false);
    expect(artifact.traces[0]!.edges.every((edge) => !('causal' in edge))).toBe(true);
    const firstContext = artifact.traces[0]!.edges.find((edge) => edge.edge_class === 'context');
    expect(firstContext).toMatchObject({
      from_node_id: expect.stringMatching(/^message_/),
      to_node_id: expect.stringMatching(/^message_/),
      basis: {
        actual_adjacent_gap_ms: 60_000,
        shared_registered_program_ids: [a],
        ordering_rule: 'timestamp_ms_then_observation_id',
      },
    });
    expect(firstContext?.evidence_refs.some((reference) => reference.kind === 'registry_declaration'))
      .toBe(true);
  });

  test('does not join wallet-only coincidence or cross a fifteen-minute span', () => {
    const wallet = actor('8');
    const unknownA = actor('9');
    const unknownB = actor('7');
    const program = actor('a');
    const artifact = buildTraceArtifact(normalization([
      observation({
        id: '1', at: 1_000, caller: wallet, callee: unknownA,
        callerState: 'unknown', calleeState: 'unknown',
      }),
      observation({
        id: '2', at: 61_000, caller: wallet, callee: unknownB,
        callerState: 'unknown', calleeState: 'unknown',
      }),
      observation({ id: '3', at: 100_000, caller: program, callee: actor('b') }),
      observation({ id: '4', at: 1_000_001, caller: program, callee: actor('c') }),
    ]));

    expect(artifact.traces).toHaveLength(4);
    expect(artifact.traces.every((trace) => trace.kind === 'observed_trace')).toBe(true);
  });

  test('publishes deterministic 2/5/10-minute sensitivity results', () => {
    const a = actor('a');
    const artifact = buildTraceArtifact(normalization([
      observation({ id: '1', at: 1_000, caller: a, callee: actor('b') }),
      observation({ id: '2', at: 181_000, caller: a, callee: actor('c') }),
      observation({ id: '3', at: 541_000, caller: a, callee: actor('d') }),
    ]));

    expect(artifact.context_sensitivity).toEqual([
      expect.objectContaining({
        max_adjacent_gap_ms: 120_000,
        context_cluster_count: 0,
        membership_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
      expect.objectContaining({
        max_adjacent_gap_ms: 300_000,
        context_cluster_count: 1,
        membership_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
      expect.objectContaining({
        max_adjacent_gap_ms: 600_000,
        context_cluster_count: 1,
        membership_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    ]);
    expect(new Set(artifact.context_sensitivity.map((item) => item.membership_sha256)).size)
      .toBe(3);
  });

  test('freezes inclusive gap/span boundaries and the fifty-member split', () => {
    const a = actor('a');
    const exactGap = buildTraceArtifact(normalization([
      observation({ id: '1', at: 0, caller: a, callee: actor('b') }),
      observation({ id: '2', at: 300_000, caller: a, callee: actor('c') }),
    ]));
    expect(exactGap.traces).toHaveLength(1);
    expect(exactGap.traces[0]!.kind).toBe('context_cluster');

    const overGap = buildTraceArtifact(normalization([
      observation({ id: '1', at: 0, caller: a, callee: actor('b') }),
      observation({ id: '2', at: 300_001, caller: a, callee: actor('c') }),
    ]));
    expect(overGap.traces).toHaveLength(2);

    const span = buildTraceArtifact(normalization([
      observation({ id: '1', at: 0, caller: a, callee: actor('b') }),
      observation({ id: '2', at: 300_000, caller: a, callee: actor('c') }),
      observation({ id: '3', at: 600_000, caller: a, callee: actor('d') }),
      observation({ id: '4', at: 900_000, caller: a, callee: actor('e') }),
      observation({ id: '5', at: 900_001, caller: a, callee: actor('f') }),
    ]));
    expect(span.traces.map((trace) => trace.observation_count).sort((aCount, bCount) => bCount - aCount))
      .toEqual([4, 1]);

    const capped = buildTraceArtifact(normalization(Array.from({ length: 51 }, (_, index) => (
      observation({
        id: String(index + 1),
        at: index,
        caller: a,
        callee: actor(index % 10 === 0 ? 'b' : 'c'),
      })
    ))));
    expect(capped.traces.map((trace) => trace.observation_count).sort((aCount, bCount) => bCount - aCount))
      .toEqual([50, 1]);
  });

  test('partitions windows and lets an unrelated interposed row break context', () => {
    const a = actor('a');
    const crossWindow = buildTraceArtifact(normalization([
      observation({ id: '1', at: 1_000, caller: a, callee: actor('b'), windowKind: 'previous' }),
      observation({ id: '2', at: 1_001, caller: a, callee: actor('c') }),
    ]));
    expect(crossWindow.traces).toHaveLength(2);

    const interposed = buildTraceArtifact(normalization([
      observation({ id: '1', at: 1_000, caller: a, callee: actor('b') }),
      observation({ id: '2', at: 1_001, caller: actor('7'), callee: actor('8') }),
      observation({ id: '3', at: 1_002, caller: a, callee: actor('c') }),
    ]));
    expect(interposed.traces).toHaveLength(3);
  });

  test('records every shared declared program and rejects contradictory duplicate facts', () => {
    const a = actor('a');
    const b = actor('b');
    const first = observation({ id: '1', at: 1_000, caller: a, callee: b });
    const second = observation({ id: '2', at: 2_000, caller: a, callee: b });
    const artifact = buildTraceArtifact(normalization([first, second]));
    const edge = artifact.traces[0]!.edges.find((candidate) => candidate.edge_class === 'context');
    expect(edge?.basis).toMatchObject({ shared_registered_program_ids: [a, b] });
    expect(edge?.evidence_refs.filter((reference) => reference.kind === 'registry_declaration'))
      .toHaveLength(2);

    const contradictory = {
      ...first,
      observation_fact_sha256: 'f'.repeat(64),
    };
    expect(() => buildTraceArtifact(normalization([first, contradictory])))
      .toThrow('Conflicting normalized facts reused observation ID');

    const contradictoryRepresentation = { ...first, window_kind: 'previous' as const };
    expect(() => buildTraceArtifact(normalization([first, contradictoryRepresentation])))
      .toThrow('Contradictory normalized representations reused observation ID');
  });
});
