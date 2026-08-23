import type { NormalizedObservation } from '../evidence/normalize.js';
import { stableId } from './stable-id.js';
import type { ContextLink } from './context-rules.js';
import type { ContextEdge, ObservedEdge } from './types.js';

export function observedEdges(input: {
  observation: NormalizedObservation;
  caller_node_id: string;
  message_node_id: string;
  callee_node_id: string;
}): ObservedEdge[] {
  const evidence = [{
    kind: 'raw_interaction_record' as const,
    record: input.observation.evidence,
  }];
  return [
    {
      edge_id: stableId('edge_', 'aan-tv/trace-edge/v1', {
        observation_id: input.observation.observation_id,
        relationship: 'projected_source',
      }),
      edge_class: 'observed',
      relationship: 'projected_source',
      from_node_id: input.caller_node_id,
      to_node_id: input.message_node_id,
      observation_id: input.observation.observation_id,
      basis: {
        kind: 'source_row_field',
        source_field: 'caller',
        source_event_semantics: 'queued_message_projection',
        capability_key: 'interaction.queued_edge',
      },
      evidence_refs: evidence,
    },
    {
      edge_id: stableId('edge_', 'aan-tv/trace-edge/v1', {
        observation_id: input.observation.observation_id,
        relationship: 'projected_target',
      }),
      edge_class: 'observed',
      relationship: 'projected_target',
      from_node_id: input.message_node_id,
      to_node_id: input.callee_node_id,
      observation_id: input.observation.observation_id,
      basis: {
        kind: 'source_row_field',
        source_field: 'callee',
        source_event_semantics: 'queued_message_projection',
        capability_key: 'interaction.queued_edge',
      },
      evidence_refs: evidence,
    },
  ];
}

export function contextEdge(input: {
  link: ContextLink;
  from_node_id: string;
  to_node_id: string;
}): ContextEdge {
  const memberObservationIds: [string, string] = [
    input.link.left.observation_id,
    input.link.right.observation_id,
  ];
  const sharedProgramIds = input.link.shared_registered_programs
    .map((program) => program.program_id);
  return {
    edge_id: stableId('edge_', 'aan-tv/trace-edge/v1', {
      relationship: 'same_context_window',
      member_observation_ids: memberObservationIds,
      shared_registered_program_ids: sharedProgramIds,
      actual_adjacent_gap_ms: input.link.actual_adjacent_gap_ms,
    }),
    edge_class: 'context',
    relationship: 'same_context_window',
    from_node_id: input.from_node_id,
    to_node_id: input.to_node_id,
    basis: {
      kind: 'method_rule',
      rule_id: 'shared-registered-program-time-v1',
      max_adjacent_gap_ms: 300_000,
      max_cluster_span_ms: 900_000,
      actual_adjacent_gap_ms: input.link.actual_adjacent_gap_ms,
      shared_registered_program_ids: sharedProgramIds,
      ordering_rule: 'timestamp_ms_then_observation_id',
      threshold_comparison: 'inclusive',
    },
    evidence_refs: [
      { kind: 'raw_interaction_record', record: input.link.left.evidence },
      { kind: 'raw_interaction_record', record: input.link.right.evidence },
      ...input.link.shared_registered_programs.map((program) => ({
        kind: 'registry_declaration' as const,
        program_id: program.program_id,
        record: program.declaration_evidence,
      })),
      {
        kind: 'context_rule',
        rule_id: 'shared-registered-program-time-v1',
        member_observation_ids: memberObservationIds,
        shared_registered_program_ids: sharedProgramIds,
      },
    ],
  };
}
