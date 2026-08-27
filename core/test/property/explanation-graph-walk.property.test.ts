import { describe, expect, test } from 'vitest';
import { Value } from '@sinclair/typebox/value';

import { contentSha256 } from '../../src/evidence/canonical.js';
import {
  analyzeTraceGraph,
  analyzeWindowComponents,
} from '../../src/explanations/graph-walk.js';
import {
  acceptedTraces,
  fixtureActor,
  traceObservation,
} from '../helpers/trace-fixture.js';
import { TraceSchema, type Trace } from '../../src/traces/types.js';

function rehashTrace(candidate: Trace): Trace {
  const { trace_sha256: _discarded, ...withoutHash } = candidate;
  void _discarded;
  return {
    ...withoutHash,
    trace_sha256: contentSha256(withoutHash),
  } as Trace;
}

describe('explanation graph-walk properties', () => {
  test('input shuffle and byte-identical duplicates do not change trace or window analysis', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: b }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: c }),
      traceObservation({ id: '3', at: 3_000, caller: c, callee: a }),
    ];
    const [trace] = acceptedTraces(observations);
    const expectedTrace = analyzeTraceGraph(trace!, observations);
    const expectedWindow = analyzeWindowComponents(observations, 'current');

    for (const permutation of [
      [observations[2]!, observations[0]!, observations[1]!],
      [
        observations[1]!, observations[1]!, observations[2]!,
        observations[0]!, observations[0]!,
      ],
    ]) {
      expect(analyzeTraceGraph(trace!, permutation)).toEqual(expectedTrace);
      expect(analyzeWindowComponents(permutation, 'current')).toEqual(expectedWindow);
    }
  });

  test('conflicting normalized representations that reuse an observation ID fail closed', () => {
    const observation = traceObservation({
      id: '1', at: 1_000, caller: fixtureActor('a'), callee: fixtureActor('b'),
    });
    const [trace] = acceptedTraces([observation]);
    const conflict = {
      ...observation,
      origin: { value: 'wallet_initiated', basis: 'upstream_projection' as const },
    };

    expect(() => analyzeTraceGraph(trace!, [observation, conflict]))
      .toThrow('Conflicting normalized observation reused ID');
    expect(() => analyzeWindowComponents([observation, conflict], 'current'))
      .toThrow('Conflicting normalized observation reused ID');
  });

  test('dense overlapping cycles emit one bounded witness per strongly connected component', () => {
    const a = fixtureActor('a');
    const b = fixtureActor('b');
    const c = fixtureActor('c');
    const d = fixtureActor('d');
    const pairs = [
      [a, b], [b, c], [c, a], [a, d], [d, b], [b, d],
      [d, c], [c, b], [b, a], [a, c], [c, d], [d, a],
    ] as const;
    const observations = pairs.map(([caller, callee], index) => traceObservation({
      id: String(index + 1),
      at: index * 1_000,
      caller,
      callee,
    }));
    const [trace] = acceptedTraces(observations);

    const witnesses = analyzeTraceGraph(trace!, observations).directed_cycle_witnesses;

    expect(witnesses).toHaveLength(1);
    expect(witnesses[0]!.application_ids[0]).toBe(a);
    expect(witnesses[0]!.application_ids.at(-1)).toBe(a);
    expect(witnesses[0]!.application_ids.length).toBeLessThanOrEqual(5);
    expect(new Set(witnesses[0]!.application_ids.slice(0, -1)).size)
      .toBe(witnesses[0]!.application_ids.length - 1);
  });

  test('a schema-valid trace with a missing projected edge fails reconstruction', () => {
    const a = fixtureActor('a');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: fixtureActor('b') }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: fixtureActor('c') }),
      traceObservation({ id: '3', at: 3_000, caller: a, callee: fixtureActor('d') }),
    ];
    const [trace] = acceptedTraces(observations);
    const missingEdge = rehashTrace({
      ...trace!,
      edges: trace!.edges.filter((edge) => !(
        edge.edge_class === 'observed'
        && edge.observation_id === observations[1]!.observation_id
        && edge.relationship === 'projected_target'
      )),
    } as Trace);

    expect(Value.Check(TraceSchema, missingEdge)).toBe(true);
    expect(() => analyzeTraceGraph(missingEdge, observations))
      .toThrow('exactly one projected_target edge');
  });

  test('duplicate and conflicting reconstructed links fail even when the payload is rehashed', () => {
    const a = fixtureActor('a');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: fixtureActor('b') }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: fixtureActor('c') }),
      traceObservation({ id: '3', at: 3_000, caller: a, callee: fixtureActor('d') }),
    ];
    const [trace] = acceptedTraces(observations);
    const firstObserved = trace!.edges.find((edge) => edge.edge_class === 'observed')!;
    const duplicateEdge = rehashTrace({
      ...trace!,
      edges: [...trace!.edges, firstObserved],
    } as Trace);
    expect(Value.Check(TraceSchema, duplicateEdge)).toBe(true);
    expect(() => analyzeTraceGraph(duplicateEdge, observations))
      .toThrow('duplicate edge ID');

    const otherActor = trace!.nodes.find((node) => (
      node.node_kind === 'actor'
      && node.node_id !== firstObserved.from_node_id
    ));
    const conflictingEdge = rehashTrace({
      ...trace!,
      edges: trace!.edges.map((edge) => (
        edge.edge_id === firstObserved.edge_id
          ? { ...edge, from_node_id: otherActor!.node_id }
          : edge
      )),
    } as Trace);
    expect(Value.Check(TraceSchema, conflictingEdge)).toBe(true);
    expect(() => analyzeTraceGraph(conflictingEdge, observations))
      .toThrow('projected_source edge did not match normalization');
  });

  test('duplicate and conflicting message-observation links fail reconstruction', () => {
    const a = fixtureActor('a');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: fixtureActor('b') }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: fixtureActor('c') }),
      traceObservation({ id: '3', at: 3_000, caller: a, callee: fixtureActor('d') }),
    ];
    const [trace] = acceptedTraces(observations);
    const message = trace!.nodes.find((node) => (
      node.node_kind === 'message_observation'
      && node.observation_id === observations[0]!.observation_id
    ))!;
    const duplicateMessage = rehashTrace({
      ...trace!,
      nodes: [...trace!.nodes, message],
    } as Trace);
    expect(Value.Check(TraceSchema, duplicateMessage)).toBe(true);
    expect(() => analyzeTraceGraph(duplicateMessage, observations))
      .toThrow('duplicate node ID');

    const conflictingMessage = rehashTrace({
      ...trace!,
      nodes: trace!.nodes.map((node) => (
        node.node_id === message.node_id
          ? { ...node, observation_id: observations[1]!.observation_id }
          : node
      )),
    } as Trace);
    expect(Value.Check(TraceSchema, conflictingMessage)).toBe(true);
    expect(() => analyzeTraceGraph(conflictingMessage, observations))
      .toThrow('message node did not match normalization');
  });

  test('a rehashed trace cannot replace its canonical observation-link order', () => {
    const a = fixtureActor('a');
    const observations = [
      traceObservation({ id: '1', at: 1_000, caller: a, callee: fixtureActor('b') }),
      traceObservation({ id: '2', at: 2_000, caller: a, callee: fixtureActor('c') }),
      traceObservation({ id: '3', at: 3_000, caller: a, callee: fixtureActor('d') }),
    ];
    const [trace] = acceptedTraces(observations);
    const reordered = rehashTrace({
      ...trace!,
      observation_ids: [...trace!.observation_ids].reverse(),
    } as Trace);

    expect(Value.Check(TraceSchema, reordered)).toBe(true);
    expect(() => analyzeTraceGraph(reordered, observations))
      .toThrow('canonical timeline order');
  });
});
