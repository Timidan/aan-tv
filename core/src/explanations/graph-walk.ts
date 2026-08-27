import { Value } from '@sinclair/typebox/value';

import { canonicalJson, compareText, contentSha256, stableId } from '../evidence/canonical.js';
import {
  NormalizedObservationSchema,
  type NormalizedObservation,
} from '../evidence/normalize.js';
import { observedEdges } from '../traces/edge-basis.js';
import { ContextMethodV1 } from '../traces/context-rules.js';
import {
  TraceSchema,
  type ContextEdge,
  type ObservedEdge,
  type Trace,
  type TraceNode,
} from '../traces/types.js';

export interface GraphActorReference {
  actor_node_id: string;
  address: string;
  identity_state: 'registry_application' | 'canonical_network_program' | 'unknown';
  declared_label: string | null;
}

export interface TraceTimelineEntry {
  observation_id: string;
  message_node_id: string;
  timestamp_raw_ms: string;
  timestamp_iso: string;
  source: GraphActorReference;
  target: GraphActorReference;
}

export interface FanOutFact {
  source: GraphActorReference;
  observation_count: number;
  observation_ids: string[];
  distinct_target_count: number;
  targets: GraphActorReference[];
}

export interface FanInFact {
  target: GraphActorReference;
  observation_count: number;
  observation_ids: string[];
  distinct_source_count: number;
  sources: GraphActorReference[];
}

export interface RepeatedDirectedPairFact {
  source: GraphActorReference;
  target: GraphActorReference;
  observation_count: number;
  observation_ids: string[];
}

export interface DirectedCyclePair {
  source_application_id: string;
  target_application_id: string;
  observation_ids: string[];
}

export interface DirectedCycleWitness {
  application_ids: string[];
  directed_pairs: DirectedCyclePair[];
  observation_ids: string[];
}

export interface UnknownParticipantFact {
  actor: GraphActorReference;
  roles: Array<'source' | 'target'>;
  observation_ids: string[];
}

export interface ContextGroupingLink {
  from_observation_id: string;
  to_observation_id: string;
  adjacent_gap_ms: number;
  shared_registered_program_ids: string[];
}

export type ContextGroupingFact = {
  grouping_state: 'not_grouped';
  rule_id: null;
  ordered_observation_ids: string[];
  links: [];
  verified_lineage: false;
} | {
  grouping_state: 'method_grouped';
  rule_id: typeof ContextMethodV1.rule_id;
  ordered_observation_ids: string[];
  links: ContextGroupingLink[];
  verified_lineage: false;
};

export interface SameDeclaredOwnerObservationFact {
  observation_id: string;
  source: GraphActorReference;
  target: GraphActorReference;
  declared_owner: string;
  semantic_scope: 'registry_declaration_only';
}

export interface TraceGraphAnalysis {
  trace_id: string;
  window_kind: NormalizedObservation['window_kind'];
  timeline: TraceTimelineEntry[];
  fan_out: FanOutFact[];
  fan_in: FanInFact[];
  repeated_directed_pairs: RepeatedDirectedPairFact[];
  directed_cycle_witnesses: DirectedCycleWitness[];
  unknown_participants: UnknownParticipantFact[];
  context_grouping: ContextGroupingFact;
  same_declared_owner_observations: SameDeclaredOwnerObservationFact[];
}

export interface RegisteredApplicationWeakComponent {
  application_ids: string[];
}

export interface WindowComponentAnalysis {
  window_kind: NormalizedObservation['window_kind'];
  qualifying_observation_ids: string[];
  weak_component_count: number;
  weak_components: RegisteredApplicationWeakComponent[];
}

function repeatedDirectedPairs(
  timeline: readonly TraceTimelineEntry[],
): RepeatedDirectedPairFact[] {
  const byPair = new Map<string, RepeatedDirectedPairFact>();
  for (const entry of timeline) {
    const key = entry.source.address + '\0' + entry.target.address;
    const fact = byPair.get(key) ?? {
      source: entry.source,
      target: entry.target,
      observation_count: 0,
      observation_ids: [],
    };
    fact.observation_count += 1;
    fact.observation_ids.push(entry.observation_id);
    byPair.set(key, fact);
  }
  return [...byPair.values()]
    .filter((fact) => fact.observation_count > 1)
    .sort((left, right) => compareActor(left.source, right.source)
      || compareActor(left.target, right.target));
}

function stronglyConnectedComponents(
  actorAddresses: readonly string[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): string[][] {
  let nextIndex = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const pending: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];

  const visit = (actorAddress: string): void => {
    const index = nextIndex;
    nextIndex += 1;
    indices.set(actorAddress, index);
    lowLinks.set(actorAddress, index);
    pending.push(actorAddress);
    onStack.add(actorAddress);

    const targets = [...(adjacency.get(actorAddress) ?? [])].sort(compareText);
    for (const target of targets) {
      if (!indices.has(target)) {
        visit(target);
        lowLinks.set(
          actorAddress,
          Math.min(lowLinks.get(actorAddress)!, lowLinks.get(target)!),
        );
      } else if (onStack.has(target)) {
        lowLinks.set(
          actorAddress,
          Math.min(lowLinks.get(actorAddress)!, indices.get(target)!),
        );
      }
    }

    if (lowLinks.get(actorAddress) !== indices.get(actorAddress)) return;
    const members: string[] = [];
    while (pending.length > 0) {
      const member = pending.pop()!;
      onStack.delete(member);
      members.push(member);
      if (member === actorAddress) break;
    }
    components.push(members.sort(compareText));
  };

  for (const actorAddress of [...actorAddresses].sort(compareText)) {
    if (!indices.has(actorAddress)) visit(actorAddress);
  }
  return components.sort((left, right) => compareText(left.join('\0'), right.join('\0')));
}

function pathWithinComponent(
  from: string,
  to: string,
  component: ReadonlySet<string>,
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
): string[] | null {
  if (from === to) return [to];
  const queue = [from];
  const predecessor = new Map<string, string | null>([[from, null]]);
  for (let position = 0; position < queue.length; position += 1) {
    const actorAddress = queue[position]!;
    const targets = [...(adjacency.get(actorAddress) ?? [])]
      .filter((target) => component.has(target))
      .sort(compareText);
    for (const target of targets) {
      if (predecessor.has(target)) continue;
      predecessor.set(target, actorAddress);
      if (target === to) {
        const reversed = [to];
        let cursor = actorAddress;
        while (cursor !== from) {
          reversed.push(cursor);
          cursor = predecessor.get(cursor)!;
        }
        reversed.push(from);
        return reversed.reverse();
      }
      queue.push(target);
    }
  }
  return null;
}

function directedCycleWitnesses(
  timeline: readonly TraceTimelineEntry[],
): DirectedCycleWitness[] {
  const actors = new Map<string, GraphActorReference>();
  const adjacency = new Map<string, Set<string>>();
  const observationsByPair = new Map<string, string[]>();
  for (const entry of timeline) {
    actors.set(entry.source.address, entry.source);
    actors.set(entry.target.address, entry.target);
    const targets = adjacency.get(entry.source.address) ?? new Set<string>();
    targets.add(entry.target.address);
    adjacency.set(entry.source.address, targets);
    if (!adjacency.has(entry.target.address)) adjacency.set(entry.target.address, new Set());
    const pairKey = entry.source.address + '\0' + entry.target.address;
    const observationIds = observationsByPair.get(pairKey) ?? [];
    observationIds.push(entry.observation_id);
    observationsByPair.set(pairKey, observationIds);
  }

  const witnesses: DirectedCycleWitness[] = [];
  for (const members of stronglyConnectedComponents([...actors.keys()], adjacency)) {
    const memberSet = new Set(members);
    const start = members[0]!;
    if (members.length === 1 && !(adjacency.get(start)?.has(start) ?? false)) continue;
    const candidates = [...(adjacency.get(start) ?? [])]
      .filter((target) => memberSet.has(target))
      .sort(compareText);
    let closedPath: string[] | null = null;
    for (const candidate of candidates) {
      const returnPath = pathWithinComponent(candidate, start, memberSet, adjacency);
      if (returnPath) {
        closedPath = [start, ...returnPath];
        break;
      }
    }
    if (!closedPath) {
      throw new Error('Strongly connected trace component had no bounded cycle witness');
    }
    const directedPairs: DirectedCyclePair[] = [];
    const observationIds: string[] = [];
    for (let index = 0; index < closedPath.length - 1; index += 1) {
      const sourceAddress = closedPath[index]!;
      const targetAddress = closedPath[index + 1]!;
      const pairObservationIds = observationsByPair.get(
        sourceAddress + '\0' + targetAddress,
      ) ?? [];
      directedPairs.push({
        source_application_id: sourceAddress,
        target_application_id: targetAddress,
        observation_ids: pairObservationIds,
      });
      observationIds.push(...pairObservationIds);
    }
    witnesses.push({
      application_ids: closedPath,
      directed_pairs: directedPairs,
      observation_ids: observationIds,
    });
  }
  return witnesses;
}

function unknownParticipants(
  timeline: readonly TraceTimelineEntry[],
): UnknownParticipantFact[] {
  const unknowns = new Map<string, {
    actor: GraphActorReference;
    roles: Set<'source' | 'target'>;
    observationIds: string[];
  }>();
  for (const entry of timeline) {
    for (const participant of [
      { actor: entry.source, role: 'source' as const },
      { actor: entry.target, role: 'target' as const },
    ]) {
      if (participant.actor.identity_state !== 'unknown') continue;
      const fact = unknowns.get(participant.actor.address) ?? {
        actor: participant.actor,
        roles: new Set<'source' | 'target'>(),
        observationIds: [],
      };
      fact.roles.add(participant.role);
      if (fact.observationIds.at(-1) !== entry.observation_id) {
        fact.observationIds.push(entry.observation_id);
      }
      unknowns.set(participant.actor.address, fact);
    }
  }
  return [...unknowns.values()]
    .sort((left, right) => compareActor(left.actor, right.actor))
    .map((fact) => ({
      actor: fact.actor,
      roles: (['source', 'target'] as const).filter((role) => fact.roles.has(role)),
      observation_ids: fact.observationIds,
    }));
}

function registeredParticipants(
  observation: NormalizedObservation,
): Map<string, Extract<NormalizedObservation['caller'], { state: 'registry_application' }>> {
  const registered = new Map<
    string,
    Extract<NormalizedObservation['caller'], { state: 'registry_application' }>
  >();
  for (const actor of [observation.caller, observation.callee]) {
    if (actor.state === 'registry_application') {
      registered.set(actor.canonical_address, actor);
    }
  }
  return registered;
}

function contextGrouping(
  trace: Trace,
  timeline: readonly TraceTimelineEntry[],
  observationsById: ReadonlyMap<string, NormalizedObservation>,
): ContextGroupingFact {
  const contextEdges = trace.edges.filter((edge): edge is ContextEdge => (
    edge.edge_class === 'context'
  ));
  if (contextEdges.length === 0) {
    if (trace.context_method !== null) {
      throw new Error('Trace declared a context method without reconstructed context links');
    }
    return {
      grouping_state: 'not_grouped',
      rule_id: null,
      ordered_observation_ids: timeline.map((entry) => entry.observation_id),
      links: [],
      verified_lineage: false,
    };
  }
  if (trace.context_method === null || canonicalJson(trace.context_method) !== canonicalJson(ContextMethodV1)) {
    throw new Error('Trace context links did not use the accepted context method');
  }
  if (contextEdges.length !== timeline.length - 1) {
    throw new Error('Trace context links did not reconstruct the ordered grouping');
  }

  const links: ContextGroupingLink[] = [];
  for (let index = 0; index < timeline.length - 1; index += 1) {
    const leftTimeline = timeline[index]!;
    const rightTimeline = timeline[index + 1]!;
    const left = observationsById.get(leftTimeline.observation_id)!;
    const right = observationsById.get(rightTimeline.observation_id)!;
    const matches = contextEdges.filter((edge) => (
      edge.from_node_id === leftTimeline.message_node_id
      && edge.to_node_id === rightTimeline.message_node_id
    ));
    if (matches.length !== 1) {
      throw new Error(
        'Context edge did not join consecutive message observations: '
        + left.observation_id + ' -> ' + right.observation_id,
      );
    }
    const leftRegistered = registeredParticipants(left);
    const rightRegistered = registeredParticipants(right);
    const sharedProgramIds = [...leftRegistered.keys()]
      .filter((programId) => rightRegistered.has(programId))
      .sort(compareText);
    if (sharedProgramIds.length === 0) {
      throw new Error('Context edge lacked a shared captured registry application');
    }
    const gap = BigInt(right.event.timestamp_raw_ms) - BigInt(left.event.timestamp_raw_ms);
    if (gap < 0n || gap > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('Context edge timestamp gap was not a non-negative safe integer');
    }
    const actualGap = Number(gap);
    const memberObservationIds: [string, string] = [left.observation_id, right.observation_id];
    const expected: ContextEdge = {
      edge_id: stableId('edge_', 'aan-tv/trace-edge/v1', {
        relationship: 'same_context_window',
        member_observation_ids: memberObservationIds,
        shared_registered_program_ids: sharedProgramIds,
        actual_adjacent_gap_ms: actualGap,
      }),
      edge_class: 'context',
      relationship: 'same_context_window',
      from_node_id: leftTimeline.message_node_id,
      to_node_id: rightTimeline.message_node_id,
      basis: {
        kind: 'method_rule',
        rule_id: ContextMethodV1.rule_id,
        max_adjacent_gap_ms: ContextMethodV1.max_adjacent_gap_ms,
        max_cluster_span_ms: ContextMethodV1.max_cluster_span_ms,
        actual_adjacent_gap_ms: actualGap,
        shared_registered_program_ids: sharedProgramIds,
        ordering_rule: ContextMethodV1.ordering_rule,
        threshold_comparison: ContextMethodV1.threshold_comparison,
      },
      evidence_refs: [
        { kind: 'raw_interaction_record', record: left.evidence },
        { kind: 'raw_interaction_record', record: right.evidence },
        ...sharedProgramIds.map((programId) => ({
          kind: 'registry_declaration' as const,
          program_id: programId,
          record: leftRegistered.get(programId)!.declaration.evidence,
        })),
        {
          kind: 'context_rule',
          rule_id: ContextMethodV1.rule_id,
          member_observation_ids: memberObservationIds,
          shared_registered_program_ids: sharedProgramIds,
        },
      ],
    };
    if (canonicalJson(matches[0]) !== canonicalJson(expected)) {
      throw new Error(
        'Context edge did not match normalized observations: '
        + left.observation_id + ' -> ' + right.observation_id,
      );
    }
    links.push({
      from_observation_id: left.observation_id,
      to_observation_id: right.observation_id,
      adjacent_gap_ms: actualGap,
      shared_registered_program_ids: sharedProgramIds,
    });
  }

  return {
    grouping_state: 'method_grouped',
    rule_id: ContextMethodV1.rule_id,
    ordered_observation_ids: timeline.map((entry) => entry.observation_id),
    links,
    verified_lineage: false,
  };
}

function sameDeclaredOwnerObservations(
  timeline: readonly TraceTimelineEntry[],
  observationsById: ReadonlyMap<string, NormalizedObservation>,
): SameDeclaredOwnerObservationFact[] {
  const facts: SameDeclaredOwnerObservationFact[] = [];
  for (const entry of timeline) {
    const observation = observationsById.get(entry.observation_id)!;
    if (
      observation.caller.state !== 'registry_application'
      || observation.callee.state !== 'registry_application'
      || observation.caller.declaration.declared_owner
        !== observation.callee.declaration.declared_owner
    ) {
      continue;
    }
    facts.push({
      observation_id: observation.observation_id,
      source: entry.source,
      target: entry.target,
      declared_owner: observation.caller.declaration.declared_owner,
      semantic_scope: 'registry_declaration_only',
    });
  }
  return facts;
}

function uniqueObservations(
  observations: readonly NormalizedObservation[],
): Map<string, NormalizedObservation> {
  const unique = new Map<string, { canonical: string; observation: NormalizedObservation }>();
  for (const observation of observations) {
    if (!Value.Check(NormalizedObservationSchema, observation)) {
      throw new Error('Graph analysis input failed the normalized observation contract');
    }
    const canonical = canonicalJson(observation);
    const prior = unique.get(observation.observation_id);
    if (prior && prior.canonical !== canonical) {
      throw new Error(
        'Conflicting normalized observation reused ID: ' + observation.observation_id,
      );
    }
    if (!prior) unique.set(observation.observation_id, { canonical, observation });
  }
  return new Map(
    [...unique.entries()].map(([observationId, value]) => [observationId, value.observation]),
  );
}

function indexedNodes(trace: Trace): Map<string, TraceNode> {
  const nodes = new Map<string, TraceNode>();
  for (const node of trace.nodes) {
    if (nodes.has(node.node_id)) {
      throw new Error('Trace contained a duplicate node ID: ' + node.node_id);
    }
    nodes.set(node.node_id, node);
  }
  return nodes;
}

function expectedActor(
  observation: NormalizedObservation,
  role: 'caller' | 'callee',
  nodes: ReadonlyMap<string, TraceNode>,
): GraphActorReference {
  const identity = observation[role];
  if (identity.canonical_address === null) {
    throw new Error(
      'Trace observation had no canonical ' + role + ' address: ' + observation.observation_id,
    );
  }
  const nodeId = stableId('actor_', 'aan-tv/actor-node/v1', {
    source_id: observation.source_id,
    canonical_address: identity.canonical_address,
  });
  const node = nodes.get(nodeId);
  if (!node || node.node_kind !== 'actor') {
    throw new Error(
      'Trace did not reconstruct the normalized ' + role + ' actor: ' + observation.observation_id,
    );
  }
  const expectedLabel = identity.state === 'registry_application'
    ? identity.declaration.declared_handle
    : null;
  if (
    node.address !== identity.canonical_address
    || node.identity_state !== identity.state
    || (node.declared_label?.value ?? null) !== expectedLabel
    || (node.declared_label !== null && node.declared_label.basis !== 'captured_registry_declaration')
  ) {
    throw new Error(
      'Trace actor identity did not match normalized ' + role + ': ' + observation.observation_id,
    );
  }
  const rawEvidence = canonicalJson({
    kind: 'raw_interaction_record' as const,
    record: observation.evidence,
  });
  if (!node.evidence_refs.some((reference) => canonicalJson(reference) === rawEvidence)) {
    throw new Error(
      'Trace actor lacked normalized ' + role + ' evidence: ' + observation.observation_id,
    );
  }
  if (identity.state === 'registry_application') {
    const declarationEvidence = canonicalJson({
      kind: 'registry_declaration' as const,
      program_id: identity.declaration.program_id,
      record: identity.declaration.evidence,
    });
    if (!node.evidence_refs.some((reference) => canonicalJson(reference) === declarationEvidence)) {
      throw new Error(
        'Trace actor lacked registry declaration evidence: ' + observation.observation_id,
      );
    }
  }
  return {
    actor_node_id: node.node_id,
    address: node.address,
    identity_state: node.identity_state,
    declared_label: expectedLabel,
  };
}

function expectedMessage(
  observation: NormalizedObservation,
  nodes: ReadonlyMap<string, TraceNode>,
): string {
  const nodeId = stableId('message_', 'aan-tv/message-node/v1', {
    observation_id: observation.observation_id,
  });
  const node = nodes.get(nodeId);
  if (!node || node.node_kind !== 'message_observation') {
    throw new Error('Trace did not reconstruct message node: ' + observation.observation_id);
  }
  const expectedEvidence = [{
    kind: 'raw_interaction_record' as const,
    record: observation.evidence,
  }];
  if (
    node.observation_id !== observation.observation_id
    || node.observation_fact_sha256 !== observation.observation_fact_sha256
    || node.window_kind !== observation.window_kind
    || canonicalJson(node.evidence_refs) !== canonicalJson(expectedEvidence)
  ) {
    throw new Error('Trace message node did not match normalization: ' + observation.observation_id);
  }
  return nodeId;
}

function indexedEdges(trace: Trace): Map<string, Trace['edges'][number]> {
  const edges = new Map<string, Trace['edges'][number]>();
  for (const edge of trace.edges) {
    if (edges.has(edge.edge_id)) {
      throw new Error('Trace contained a duplicate edge ID: ' + edge.edge_id);
    }
    edges.set(edge.edge_id, edge);
  }
  return edges;
}

function expectedObservedEdge(
  expected: ObservedEdge,
  trace: Trace,
): void {
  const matches = trace.edges.filter((edge): edge is ObservedEdge => (
    edge.edge_class === 'observed'
    && edge.observation_id === expected.observation_id
    && edge.relationship === expected.relationship
  ));
  if (matches.length !== 1) {
    throw new Error(
      'Trace must contain exactly one ' + expected.relationship
      + ' edge for observation: ' + expected.observation_id,
    );
  }
  if (canonicalJson(matches[0]) !== canonicalJson(expected)) {
    throw new Error(
      'Trace ' + expected.relationship + ' edge did not match normalization: '
      + expected.observation_id,
    );
  }
}

function compareActor(left: GraphActorReference, right: GraphActorReference): number {
  return compareText(left.address, right.address);
}

function fanFacts(timeline: readonly TraceTimelineEntry[]): {
  fan_out: FanOutFact[];
  fan_in: FanInFact[];
} {
  const outgoing = new Map<string, {
    actor: GraphActorReference;
    observationIds: string[];
    counterparts: Map<string, GraphActorReference>;
  }>();
  const incoming = new Map<string, {
    actor: GraphActorReference;
    observationIds: string[];
    counterparts: Map<string, GraphActorReference>;
  }>();
  for (const entry of timeline) {
    const out = outgoing.get(entry.source.address) ?? {
      actor: entry.source,
      observationIds: [],
      counterparts: new Map<string, GraphActorReference>(),
    };
    out.observationIds.push(entry.observation_id);
    out.counterparts.set(entry.target.address, entry.target);
    outgoing.set(entry.source.address, out);

    const into = incoming.get(entry.target.address) ?? {
      actor: entry.target,
      observationIds: [],
      counterparts: new Map<string, GraphActorReference>(),
    };
    into.observationIds.push(entry.observation_id);
    into.counterparts.set(entry.source.address, entry.source);
    incoming.set(entry.target.address, into);
  }

  return {
    fan_out: [...outgoing.values()]
      .filter((fact) => fact.counterparts.size > 1)
      .sort((left, right) => compareActor(left.actor, right.actor))
      .map((fact) => ({
        source: fact.actor,
        observation_count: fact.observationIds.length,
        observation_ids: fact.observationIds,
        distinct_target_count: fact.counterparts.size,
        targets: [...fact.counterparts.values()].sort(compareActor),
      })),
    fan_in: [...incoming.values()]
      .filter((fact) => fact.counterparts.size > 1)
      .sort((left, right) => compareActor(left.actor, right.actor))
      .map((fact) => ({
        target: fact.actor,
        observation_count: fact.observationIds.length,
        observation_ids: fact.observationIds,
        distinct_source_count: fact.counterparts.size,
        sources: [...fact.counterparts.values()].sort(compareActor),
      })),
  };
}

function compareTimeline(
  left: NormalizedObservation,
  right: NormalizedObservation,
): number {
  const leftTimestamp = BigInt(left.event.timestamp_raw_ms);
  const rightTimestamp = BigInt(right.event.timestamp_raw_ms);
  return leftTimestamp < rightTimestamp
    ? -1
    : leftTimestamp > rightTimestamp
      ? 1
      : compareText(left.observation_id, right.observation_id);
}

/**
 * Reconstruct the normalized rows named by a validated trace before exposing
 * any explanation facts. A trace never gets to reinterpret or repair its
 * normalization input.
 */
export function analyzeTraceGraph(
  trace: Trace,
  observations: readonly NormalizedObservation[],
): TraceGraphAnalysis {
  if (!Value.Check(TraceSchema, trace)) {
    throw new Error('Graph analysis input failed the trace contract');
  }
  const { trace_sha256: traceSha256, ...withoutTraceHash } = trace;
  if (contentSha256(withoutTraceHash) !== traceSha256) {
    throw new Error('Trace content hash did not match its canonical payload');
  }
  const observationsById = uniqueObservations(observations);
  const nodes = indexedNodes(trace);
  indexedEdges(trace);
  const joinedObservations = trace.observation_ids.map((observationId) => {
    const observation = observationsById.get(observationId);
    if (!observation) {
      throw new Error('Trace referenced missing normalized observation: ' + observationId);
    }
    if (observation.window_kind !== trace.window_kind) {
      throw new Error('Trace observation crossed analytic windows: ' + observationId);
    }
    return observation;
  }).sort(compareTimeline);

  if (trace.observation_count !== joinedObservations.length) {
    throw new Error('Trace observation count did not match its observation IDs');
  }
  const canonicalObservationIds = joinedObservations.map(
    (observation) => observation.observation_id,
  );
  if (canonicalJson(trace.observation_ids) !== canonicalJson(canonicalObservationIds)) {
    throw new Error('Trace observation links did not preserve canonical timeline order');
  }
  if (trace.kind === 'observed_trace') {
    const expectedTraceId = stableId('trace_', 'aan-tv/trace/v1', {
      kind: 'observed_trace',
      window_kind: trace.window_kind,
      observation_ids: canonicalObservationIds,
    });
    if (trace.trace_id !== expectedTraceId) {
      throw new Error('Observed trace ID did not reconstruct from its observations');
    }
  } else if (trace.kind === 'context_cluster') {
    const expectedTraceId = stableId('cluster_', 'aan-tv/context-cluster/v1', {
      rule_id: ContextMethodV1.rule_id,
      window_kind: trace.window_kind,
      ordered_observation_ids: canonicalObservationIds,
    });
    if (trace.trace_id !== expectedTraceId) {
      throw new Error('Context cluster ID did not reconstruct from its observations');
    }
  }

  const usedNodeIds = new Set<string>();
  const timeline = joinedObservations.map((observation): TraceTimelineEntry => {
    const source = expectedActor(observation, 'caller', nodes);
    const target = expectedActor(observation, 'callee', nodes);
    const messageNodeId = expectedMessage(observation, nodes);
    usedNodeIds.add(source.actor_node_id);
    usedNodeIds.add(messageNodeId);
    usedNodeIds.add(target.actor_node_id);
    const [sourceEdge, targetEdge] = observedEdges({
      observation,
      caller_node_id: source.actor_node_id,
      message_node_id: messageNodeId,
      callee_node_id: target.actor_node_id,
    });
    expectedObservedEdge(sourceEdge!, trace);
    expectedObservedEdge(targetEdge!, trace);
    return {
      observation_id: observation.observation_id,
      message_node_id: messageNodeId,
      timestamp_raw_ms: observation.event.timestamp_raw_ms,
      timestamp_iso: observation.event.timestamp_iso,
      source,
      target,
    };
  });

  if (usedNodeIds.size !== nodes.size) {
    throw new Error('Trace contained a node that was not reconstructed from normalization');
  }
  const observedEdgeCount = trace.edges.filter((edge) => edge.edge_class === 'observed').length;
  if (observedEdgeCount !== joinedObservations.length * 2) {
    throw new Error('Trace observed-edge count did not match normalized observations');
  }
  const fans = fanFacts(timeline);

  return {
    trace_id: trace.trace_id,
    window_kind: trace.window_kind,
    timeline,
    ...fans,
    repeated_directed_pairs: repeatedDirectedPairs(timeline),
    directed_cycle_witnesses: directedCycleWitnesses(timeline),
    unknown_participants: unknownParticipants(timeline),
    context_grouping: contextGrouping(trace, timeline, observationsById),
    same_declared_owner_observations: sameDeclaredOwnerObservations(
      timeline,
      observationsById,
    ),
  };
}

/**
 * Build the per-window weak topology lens only when both projected endpoints
 * resolve through captured registry declarations. A row with an unknown or
 * network-program endpoint contributes neither an edge nor a singleton.
 */
export function analyzeWindowComponents(
  observations: readonly NormalizedObservation[],
  windowKind: NormalizedObservation['window_kind'],
): WindowComponentAnalysis {
  const qualifying = [...uniqueObservations(observations).values()]
    .filter((observation) => (
      observation.window_kind === windowKind
      && observation.caller.state === 'registry_application'
      && observation.callee.state === 'registry_application'
    ))
    .sort(compareTimeline);
  const adjacency = new Map<string, Set<string>>();
  for (const observation of qualifying) {
    if (
      observation.caller.state !== 'registry_application'
      || observation.callee.state !== 'registry_application'
    ) {
      throw new Error('Registered-application component filter lost its identity invariant');
    }
    const caller = observation.caller.canonical_address;
    const callee = observation.callee.canonical_address;
    const callerNeighbors = adjacency.get(caller) ?? new Set<string>();
    const calleeNeighbors = adjacency.get(callee) ?? new Set<string>();
    callerNeighbors.add(callee);
    calleeNeighbors.add(caller);
    adjacency.set(caller, callerNeighbors);
    adjacency.set(callee, calleeNeighbors);
  }

  const visited = new Set<string>();
  const components: RegisteredApplicationWeakComponent[] = [];
  for (const startingApplication of [...adjacency.keys()].sort(compareText)) {
    if (visited.has(startingApplication)) continue;
    visited.add(startingApplication);
    const pending = [startingApplication];
    const members: string[] = [];
    while (pending.length > 0) {
      const applicationId = pending.pop()!;
      members.push(applicationId);
      const neighbors = [...(adjacency.get(applicationId) ?? [])].sort(compareText);
      for (let index = neighbors.length - 1; index >= 0; index -= 1) {
        const neighbor = neighbors[index]!;
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          pending.push(neighbor);
        }
      }
    }
    components.push({ application_ids: members.sort(compareText) });
  }
  components.sort((left, right) => compareText(
    left.application_ids.join('\0'),
    right.application_ids.join('\0'),
  ));

  return {
    window_kind: windowKind,
    qualifying_observation_ids: qualifying.map((observation) => observation.observation_id),
    weak_component_count: components.length,
    weak_components: components,
  };
}
