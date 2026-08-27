import { describe, expect, test } from 'vitest';

import {
  analyzeTraceGraph,
  analyzeWindowComponents,
} from '../../../src/explanations/graph-walk.js';
import {
  acceptedTraces,
  fixtureActor,
  traceObservation,
} from '../../helpers/trace-fixture.js';

describe('deterministic explanation graph walk', () => {
  test('orders the trace timeline by numeric timestamp and then observation ID', () => {
    const source = fixtureActor('a');
    const observations = [
      traceObservation({ id: '3', at: 2_000, caller: source, callee: fixtureActor('d') }),
      traceObservation({ id: '2', at: 1_000, caller: source, callee: fixtureActor('c') }),
      traceObservation({ id: '1', at: 1_000, caller: source, callee: fixtureActor('b') }),
    ];
    const [trace] = acceptedTraces(observations);

    expect(analyzeTraceGraph(trace!, observations).timeline.map((item) => item.observation_id))
      .toEqual([
        observations[2]!.observation_id,
        observations[1]!.observation_id,
        observations[0]!.observation_id,
      ]);
  });

  test('keeps observation volume distinct from fan-out and fan-in counterpart counts', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: b }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: b }),
      traceObservation({ id: '3', at: 3_000, caller: a, callee: c }),
      traceObservation({ id: '4', at: 4_000, caller: c, callee: b }),
    ];
    const [trace] = acceptedTraces(observations);

    const analysis = analyzeTraceGraph(trace!, observations);

    expect(analysis.fan_out).toEqual([
      expect.objectContaining({
        source: expect.objectContaining({ address: a }),
        observation_count: 3,
        distinct_target_count: 2,
        targets: [
          expect.objectContaining({ address: b }),
          expect.objectContaining({ address: c }),
        ],
      }),
    ]);
    expect(analysis.fan_in).toEqual([
      expect.objectContaining({
        target: expect.objectContaining({ address: b }),
        observation_count: 3,
        distinct_source_count: 2,
        sources: [
          expect.objectContaining({ address: a }),
          expect.objectContaining({ address: c }),
        ],
      }),
    ]);
  });

  test('reports repeated directed pairs as observations without classifying their intent', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: b }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: b }),
    ];
    const [trace] = acceptedTraces(observations);

    const analysis = analyzeTraceGraph(trace!, observations);

    expect(analysis.repeated_directed_pairs).toEqual([{
      source: expect.objectContaining({ address: a }),
      target: expect.objectContaining({ address: b }),
      observation_count: 2,
      observation_ids: observations.map((observation) => observation.observation_id),
    }]);
    expect(JSON.stringify(analysis)).not.toContain('retry');
  });

  test('emits one canonically rotated directed witness for a three-actor cycle', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: b }),
      traceObservation({ id: '2', at: 2_000, caller: b, callee: c }),
      traceObservation({ id: '3', at: 3_000, caller: c, callee: a }),
    ];
    const [trace] = acceptedTraces(observations);

    expect(analyzeTraceGraph(trace!, observations).directed_cycle_witnesses).toEqual([{
      application_ids: [a, b, c, a],
      directed_pairs: [
        {
          source_application_id: a,
          target_application_id: b,
          observation_ids: [observations[0]!.observation_id],
        },
        {
          source_application_id: b,
          target_application_id: c,
          observation_ids: [observations[1]!.observation_id],
        },
        {
          source_application_id: c,
          target_application_id: a,
          observation_ids: [observations[2]!.observation_id],
        },
      ],
      observation_ids: observations.map((observation) => observation.observation_id),
    }]);
  });

  test('keeps unknown participants address-based and never promotes projected labels or roles', () => {
    const unknown = fixtureActor('7');
    const observation = traceObservation({
      id: '1',
      at: 1_000,
      caller: unknown,
      callee: fixtureActor('a'),
      callerState: 'unknown',
      callerProjectedLabel: 'Projected Trust Agent',
      callerProjectedKind: 'wallet',
    });
    const [trace] = acceptedTraces([observation]);

    const analysis = analyzeTraceGraph(trace!, [observation]);

    expect(analysis.unknown_participants).toEqual([{
      actor: {
        actor_node_id: expect.stringMatching(/^actor_[a-f0-9]{64}$/),
        address: unknown,
        identity_state: 'unknown',
        declared_label: null,
      },
      roles: ['source'],
      observation_ids: [observation.observation_id],
    }]);
    expect(JSON.stringify(analysis)).not.toContain('Projected Trust Agent');
    expect(JSON.stringify(analysis)).not.toContain('wallet');
  });

  test('reports a context-only cluster as method grouping without adding topology', () => {
    const a = fixtureActor('a');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: fixtureActor('b') }),
      traceObservation({ id: '2', at: 61_000, caller: fixtureActor('c'), callee: a }),
    ];
    const [trace] = acceptedTraces(observations);

    const analysis = analyzeTraceGraph(trace!, observations);

    expect(analysis.context_grouping).toEqual({
      grouping_state: 'method_grouped',
      rule_id: 'shared-registered-program-time-v1',
      ordered_observation_ids: observations.map((observation) => observation.observation_id),
      links: [{
        from_observation_id: observations[0]!.observation_id,
        to_observation_id: observations[1]!.observation_id,
        adjacent_gap_ms: 60_000,
        shared_registered_program_ids: [a],
      }],
      verified_lineage: false,
    });
    expect(analysis.directed_cycle_witnesses).toEqual([]);
    expect(analysis.repeated_directed_pairs).toEqual([]);
  });

  test('finds deterministic disconnected components from registered-application endpoints only', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const d = fixtureActor('d');
    const observations = [
      traceObservation({ id: '3', at: 3_000, caller: c, callee: d }),
      traceObservation({ id: '1', at: 1_000, caller: a, callee: b }),
      traceObservation({
        id: '2', at: 2_000, caller: fixtureActor('7'), callee: a,
        callerState: 'unknown',
      }),
    ];

    expect(analyzeWindowComponents(observations, 'current')).toEqual({
      window_kind: 'current',
      qualifying_observation_ids: [
        observations[1]!.observation_id,
        observations[0]!.observation_id,
      ],
      weak_component_count: 2,
      weak_components: [
        { application_ids: [a, b] },
        { application_ids: [c, d] },
      ],
    });
  });

  test('derives same-owner observations only from captured registry declarations', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const sharedOwner = fixtureActor('8');
    const observations = [
      traceObservation({
        id: '1', at: 1_000, caller: a, callee: b,
        callerOwner: sharedOwner, calleeOwner: sharedOwner,
      }),
      traceObservation({
        id: '2', at: 2_000, caller: a, callee: c,
        callerOwner: sharedOwner, calleeOwner: fixtureActor('9'),
      }),
    ];
    const [trace] = acceptedTraces(observations);

    expect(analyzeTraceGraph(trace!, observations).same_declared_owner_observations).toEqual([{
      observation_id: observations[0]!.observation_id,
      source: expect.objectContaining({ address: a }),
      target: expect.objectContaining({ address: b }),
      declared_owner: sharedOwner,
      semantic_scope: 'registry_declaration_only',
    }]);
  });
});
