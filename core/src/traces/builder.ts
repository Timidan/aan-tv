import { Value } from '@sinclair/typebox/value';

import {
  NormalizationArtifactSchema,
  type NormalizationArtifact,
  type NormalizedObservation,
} from '../evidence/normalize.js';
import type { ResolvedIdentity } from '../identity/index.js';
import { clusterObservations, contextSensitivity, ContextMethodV1 } from './context-rules.js';
import { contextEdge, observedEdges } from './edge-basis.js';
import { canonicalJson, compareText, contentSha256, stableId } from './stable-id.js';
import {
  TraceArtifactSchema,
  TraceSchema,
  type EvidenceReference,
  type Trace,
  type TraceArtifact,
  type TraceEdge,
  type TraceNode,
} from './types.js';

function deduplicateObservations(
  observations: NormalizedObservation[],
): NormalizedObservation[] {
  const seen = new Map<string, NormalizedObservation>();
  for (const observation of observations) {
    const prior = seen.get(observation.observation_id);
    if (!prior) {
      seen.set(observation.observation_id, observation);
      continue;
    }
    if (prior.observation_fact_sha256 !== observation.observation_fact_sha256) {
      throw new Error(
        'Conflicting normalized facts reused observation ID: ' + observation.observation_id,
      );
    }
    if (canonicalJson(prior) !== canonicalJson(observation)) {
      throw new Error(
        'Contradictory normalized representations reused observation ID: '
        + observation.observation_id,
      );
    }
  }
  return [...seen.values()].sort((left, right) => (
    Number(left.event.timestamp_raw_ms) - Number(right.event.timestamp_raw_ms)
    || compareText(left.observation_id, right.observation_id)
  ));
}

function evidenceKey(reference: EvidenceReference): string {
  return canonicalJson(reference);
}

function sortedEvidence(references: EvidenceReference[]): EvidenceReference[] {
  return [...new Map(references.map((reference) => [evidenceKey(reference), reference])).values()]
    .sort((left, right) => compareText(evidenceKey(left), evidenceKey(right)));
}

function identityNode(
  sourceId: string,
  identity: ResolvedIdentity,
  observation: NormalizedObservation,
): TraceNode {
  if (identity.canonical_address === null) {
    throw new Error('Cannot construct an actor node from a malformed actor ID');
  }
  const evidence: EvidenceReference[] = [{
    kind: 'raw_interaction_record',
    record: observation.evidence,
  }];
  if (identity.state === 'registry_application') {
    evidence.push({
      kind: 'registry_declaration',
      program_id: identity.canonical_address,
      record: identity.declaration.evidence,
    });
  }
  return {
    node_id: stableId('actor_', 'aan-tv/actor-node/v1', {
      source_id: sourceId,
      canonical_address: identity.canonical_address,
    }),
    node_kind: 'actor',
    address: identity.canonical_address,
    identity_state: identity.state,
    declared_label: identity.state === 'registry_application'
      ? {
          value: identity.declaration.declared_handle,
          basis: 'captured_registry_declaration',
        }
      : null,
    evidence_refs: sortedEvidence(evidence),
  };
}

function messageNode(observation: NormalizedObservation): TraceNode {
  return {
    node_id: stableId('message_', 'aan-tv/message-node/v1', {
      observation_id: observation.observation_id,
    }),
    node_kind: 'message_observation',
    observation_id: observation.observation_id,
    observation_fact_sha256: observation.observation_fact_sha256,
    window_kind: observation.window_kind,
    evidence_refs: [{ kind: 'raw_interaction_record', record: observation.evidence }],
  };
}

function mergeNode(nodes: Map<string, TraceNode>, candidate: TraceNode): void {
  const existing = nodes.get(candidate.node_id);
  if (!existing) {
    nodes.set(candidate.node_id, candidate);
    return;
  }
  if (existing.node_kind !== candidate.node_kind) {
    throw new Error('Trace node ID collision crossed node kinds: ' + candidate.node_id);
  }
  const existingCore = { ...existing, evidence_refs: [] };
  const candidateCore = { ...candidate, evidence_refs: [] };
  if (canonicalJson(existingCore) !== canonicalJson(candidateCore)) {
    throw new Error('Trace node identity conflicted: ' + candidate.node_id);
  }
  existing.evidence_refs = sortedEvidence([
    ...existing.evidence_refs,
    ...candidate.evidence_refs,
  ]);
}

function buildTrace(
  sourceId: string,
  group: ReturnType<typeof clusterObservations>[number],
): Trace {
  const nodes = new Map<string, TraceNode>();
  const messageNodeIds = new Map<string, string>();
  const edges: TraceEdge[] = [];
  for (const observation of group.members) {
    const caller = identityNode(sourceId, observation.caller, observation);
    const callee = identityNode(sourceId, observation.callee, observation);
    const message = messageNode(observation);
    mergeNode(nodes, caller);
    mergeNode(nodes, message);
    mergeNode(nodes, callee);
    messageNodeIds.set(observation.observation_id, message.node_id);
    edges.push(...observedEdges({
      observation,
      caller_node_id: caller.node_id,
      message_node_id: message.node_id,
      callee_node_id: callee.node_id,
    }));
  }
  for (const link of group.links) {
    const fromNodeId = messageNodeIds.get(link.left.observation_id);
    const toNodeId = messageNodeIds.get(link.right.observation_id);
    if (!fromNodeId || !toNodeId) throw new Error('Context link did not resolve to message nodes');
    edges.push(contextEdge({ link, from_node_id: fromNodeId, to_node_id: toNodeId }));
  }
  const observationIds = group.members.map((observation) => observation.observation_id);
  const windowKind = group.members[0]!.window_kind;
  if (group.members.some((observation) => observation.window_kind !== windowKind)) {
    throw new Error('A trace group crossed analytic windows');
  }
  const isCluster = group.members.length > 1;
  const traceId = isCluster
    ? stableId('cluster_', 'aan-tv/context-cluster/v1', {
        rule_id: ContextMethodV1.rule_id,
        window_kind: windowKind,
        ordered_observation_ids: observationIds,
      })
    : stableId('trace_', 'aan-tv/trace/v1', {
        kind: 'observed_trace',
        window_kind: windowKind,
        observation_ids: observationIds,
      });
  const withoutHash = {
    schema_version: 1 as const,
    trace_method_version: 'trace-v1' as const,
    trace_id: traceId,
    kind: isCluster ? 'context_cluster' as const : 'observed_trace' as const,
    window_kind: windowKind,
    observation_count: observationIds.length,
    observation_ids: observationIds,
    nodes: [...nodes.values()].sort((left, right) => compareText(left.node_id, right.node_id)),
    edges: edges.sort((left, right) => compareText(left.edge_id, right.edge_id)),
    context_method: isCluster ? { ...ContextMethodV1 } : null,
  };
  const trace = {
    ...withoutHash,
    trace_sha256: contentSha256(withoutHash),
  } as Trace;
  if (!Value.Check(TraceSchema, trace)) {
    throw new Error('Constructed trace failed its public contract: ' + traceId);
  }
  return trace;
}

export function buildTraceArtifact(normalization: NormalizationArtifact): TraceArtifact {
  if (!Value.Check(NormalizationArtifactSchema, normalization)) {
    throw new Error('Trace input failed the normalization contract');
  }
  const observations = deduplicateObservations(normalization.observations);
  const traces = clusterObservations(observations)
    .map((group) => buildTrace(normalization.source_id, group))
    .sort((left, right) => compareText(left.trace_id, right.trace_id));
  const withoutHash = {
    schema_version: 1 as const,
    trace_method_version: 'trace-v1' as const,
    normalization_input_sha256: normalization.input_sha256,
    capability_contract_sha256: normalization.capability_contract_sha256,
    coverage_contract_sha256: normalization.coverage_contract_sha256,
    context_method: { ...ContextMethodV1 },
    context_sensitivity: contextSensitivity(observations),
    traces,
  };
  const artifact: TraceArtifact = {
    ...withoutHash,
    semantic_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(TraceArtifactSchema, artifact)) {
    throw new Error('Trace artifact failed its public contract');
  }
  return artifact;
}
