import { Type, type Static } from '@sinclair/typebox';

import { ProjectionRecordRefSchema, RawRecordRefSchema } from '../identity/index.js';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const ActorAddressSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const ActorNodeIdSchema = Type.String({ pattern: '^actor_[a-f0-9]{64}$' });
const MessageNodeIdSchema = Type.String({ pattern: '^message_[a-f0-9]{64}$' });
const EdgeIdSchema = Type.String({ pattern: '^edge_[a-f0-9]{64}$' });
const ObservationIdSchema = Type.String({ pattern: '^obs_[a-f0-9]{64}$' });

export const ContextMethodSchema = Type.Object({
  method_version: Type.Literal('context-v1'),
  rule_id: Type.Literal('shared-registered-program-time-v1'),
  max_adjacent_gap_ms: Type.Literal(300_000),
  max_cluster_span_ms: Type.Literal(900_000),
  max_observations: Type.Literal(50),
  ordering_rule: Type.Literal('timestamp_ms_then_observation_id'),
  threshold_comparison: Type.Literal('inclusive'),
  window_partition: Type.Literal('current_previous_separate'),
  consecutive_scope: Type.Literal('global_within_window'),
  singleton_policy: Type.Literal('observed_trace'),
  cap_split_policy: Type.Literal('start_new_cluster'),
  shared_identity_requirement: Type.Literal('captured_registry_application'),
  wallet_only_join: Type.Literal(false),
  cross_window_join: Type.Literal(false),
}, { additionalProperties: false });

export const ContextSensitivitySchema = Type.Object({
  max_adjacent_gap_ms: Type.Union([
    Type.Literal(120_000),
    Type.Literal(300_000),
    Type.Literal(600_000),
  ]),
  context_cluster_count: Type.Integer({ minimum: 0 }),
  clustered_observation_count: Type.Integer({ minimum: 0 }),
  max_cluster_size: Type.Integer({ minimum: 0 }),
  membership_sha256: Sha256Schema,
}, { additionalProperties: false });

const RawInteractionEvidenceSchema = Type.Object({
  kind: Type.Literal('raw_interaction_record'),
  record: ProjectionRecordRefSchema,
}, { additionalProperties: false });

const RegistryEvidenceSchema = Type.Object({
  kind: Type.Literal('registry_declaration'),
  program_id: ActorAddressSchema,
  record: RawRecordRefSchema,
}, { additionalProperties: false });

const ContextRuleEvidenceSchema = Type.Object({
  kind: Type.Literal('context_rule'),
  rule_id: Type.Literal('shared-registered-program-time-v1'),
  member_observation_ids: Type.Tuple([ObservationIdSchema, ObservationIdSchema]),
  shared_registered_program_ids: Type.Array(ActorAddressSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

export const EvidenceReferenceSchema = Type.Union([
  RawInteractionEvidenceSchema,
  RegistryEvidenceSchema,
  ContextRuleEvidenceSchema,
]);

const ActorNodeSchema = Type.Object({
  node_id: ActorNodeIdSchema,
  node_kind: Type.Literal('actor'),
  address: ActorAddressSchema,
  identity_state: Type.Union([
    Type.Literal('registry_application'),
    Type.Literal('canonical_network_program'),
    Type.Literal('unknown'),
  ]),
  declared_label: Type.Union([
    Type.Object({
      value: Type.String({ minLength: 1 }),
      basis: Type.Literal('captured_registry_declaration'),
    }, { additionalProperties: false }),
    Type.Null(),
  ]),
  evidence_refs: Type.Array(EvidenceReferenceSchema, { minItems: 1 }),
}, { additionalProperties: false });

const MessageNodeSchema = Type.Object({
  node_id: MessageNodeIdSchema,
  node_kind: Type.Literal('message_observation'),
  observation_id: ObservationIdSchema,
  observation_fact_sha256: Sha256Schema,
  window_kind: Type.Union([Type.Literal('current'), Type.Literal('previous')]),
  evidence_refs: Type.Array(EvidenceReferenceSchema, { minItems: 1 }),
}, { additionalProperties: false });

export const TraceNodeSchema = Type.Union([ActorNodeSchema, MessageNodeSchema]);

export const ObservedEdgeSchema = Type.Union([
  Type.Object({
    edge_id: EdgeIdSchema,
    edge_class: Type.Literal('observed'),
    relationship: Type.Literal('projected_source'),
    from_node_id: ActorNodeIdSchema,
    to_node_id: MessageNodeIdSchema,
    observation_id: ObservationIdSchema,
    basis: Type.Object({
      kind: Type.Literal('source_row_field'),
      source_field: Type.Literal('caller'),
      source_event_semantics: Type.Literal('queued_message_projection'),
      capability_key: Type.Literal('interaction.queued_edge'),
    }, { additionalProperties: false }),
    evidence_refs: Type.Array(RawInteractionEvidenceSchema, { minItems: 1 }),
  }, { additionalProperties: false }),
  Type.Object({
    edge_id: EdgeIdSchema,
    edge_class: Type.Literal('observed'),
    relationship: Type.Literal('projected_target'),
    from_node_id: MessageNodeIdSchema,
    to_node_id: ActorNodeIdSchema,
    observation_id: ObservationIdSchema,
    basis: Type.Object({
      kind: Type.Literal('source_row_field'),
      source_field: Type.Literal('callee'),
      source_event_semantics: Type.Literal('queued_message_projection'),
      capability_key: Type.Literal('interaction.queued_edge'),
    }, { additionalProperties: false }),
    evidence_refs: Type.Array(RawInteractionEvidenceSchema, { minItems: 1 }),
  }, { additionalProperties: false }),
]);

export const ContextEdgeSchema = Type.Object({
  edge_id: EdgeIdSchema,
  edge_class: Type.Literal('context'),
  relationship: Type.Literal('same_context_window'),
  from_node_id: MessageNodeIdSchema,
  to_node_id: MessageNodeIdSchema,
  basis: Type.Object({
    kind: Type.Literal('method_rule'),
    rule_id: Type.Literal('shared-registered-program-time-v1'),
    max_adjacent_gap_ms: Type.Literal(300_000),
    max_cluster_span_ms: Type.Literal(900_000),
    actual_adjacent_gap_ms: Type.Integer({ minimum: 0, maximum: 300_000 }),
    shared_registered_program_ids: Type.Array(ActorAddressSchema, {
      minItems: 1,
      uniqueItems: true,
    }),
    ordering_rule: Type.Literal('timestamp_ms_then_observation_id'),
    threshold_comparison: Type.Literal('inclusive'),
  }, { additionalProperties: false }),
  evidence_refs: Type.Array(EvidenceReferenceSchema, { minItems: 3 }),
}, { additionalProperties: false });

export const VerifiedEdgeSchema = Type.Object({
  edge_id: EdgeIdSchema,
  edge_class: Type.Literal('verified'),
  relationship: Type.Union([
    Type.Literal('message_lineage'),
    Type.Literal('reply_reference'),
  ]),
  from_node_id: MessageNodeIdSchema,
  to_node_id: MessageNodeIdSchema,
  basis: Type.Object({
    kind: Type.Literal('explicit_source_field'),
    source_field: Type.Union([Type.Literal('parent_message_id'), Type.Literal('reply_to')]),
    capability_key: Type.Union([
      Type.Literal('interaction.causality'),
      Type.Literal('interaction.reply_reference'),
    ]),
  }, { additionalProperties: false }),
  evidence_refs: Type.Array(RawInteractionEvidenceSchema, { minItems: 2 }),
}, { additionalProperties: false });

export const TraceEdgeSchema = Type.Union([
  ObservedEdgeSchema,
  ContextEdgeSchema,
  VerifiedEdgeSchema,
]);

const TraceBase = {
  schema_version: Type.Literal(1),
  trace_method_version: Type.Literal('trace-v1'),
  trace_sha256: Sha256Schema,
  window_kind: Type.Union([Type.Literal('current'), Type.Literal('previous')]),
  observation_count: Type.Integer({ minimum: 1 }),
  observation_ids: Type.Array(ObservationIdSchema, { minItems: 1, uniqueItems: true }),
  nodes: Type.Array(TraceNodeSchema, { minItems: 2 }),
};

const ObservedTraceSchema = Type.Object({
  ...TraceBase,
  trace_id: Type.String({ pattern: '^trace_[a-f0-9]{64}$' }),
  kind: Type.Literal('observed_trace'),
  edges: Type.Array(ObservedEdgeSchema, { minItems: 2 }),
  context_method: Type.Null(),
}, { additionalProperties: false });

export const ContextClusterSchema = Type.Object({
  ...TraceBase,
  trace_id: Type.String({ pattern: '^cluster_[a-f0-9]{64}$' }),
  kind: Type.Literal('context_cluster'),
  edges: Type.Array(Type.Union([ObservedEdgeSchema, ContextEdgeSchema]), { minItems: 5 }),
  context_method: ContextMethodSchema,
}, {
  $id: 'https://aan.tv/schemas/context-cluster.schema.json',
  additionalProperties: false,
});

const VerifiedTraceSchema = Type.Object({
  ...TraceBase,
  trace_id: Type.String({ pattern: '^trace_[a-f0-9]{64}$' }),
  kind: Type.Literal('verified_trace'),
  edges: Type.Array(Type.Union([ObservedEdgeSchema, VerifiedEdgeSchema]), { minItems: 5 }),
  context_method: Type.Null(),
}, { additionalProperties: false });

const MixedTraceSchema = Type.Object({
  ...TraceBase,
  trace_id: Type.String({ pattern: '^trace_[a-f0-9]{64}$' }),
  kind: Type.Literal('mixed_trace'),
  edges: Type.Array(TraceEdgeSchema, { minItems: 6 }),
  context_method: ContextMethodSchema,
}, { additionalProperties: false });

export const TraceSchema = Type.Union([
  ObservedTraceSchema,
  ContextClusterSchema,
  VerifiedTraceSchema,
  MixedTraceSchema,
], { $id: 'https://aan.tv/schemas/trace.schema.json' });

export const TraceArtifactSchema = Type.Object({
  schema_version: Type.Literal(1),
  trace_method_version: Type.Literal('trace-v1'),
  normalization_input_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
  context_method: ContextMethodSchema,
  context_sensitivity: Type.Array(ContextSensitivitySchema, { minItems: 3, maxItems: 3 }),
  semantic_sha256: Sha256Schema,
  traces: Type.Array(TraceSchema),
}, {
  $id: 'https://aan.tv/schemas/trace-artifact.schema.json',
  additionalProperties: false,
});

export type ContextMethod = Static<typeof ContextMethodSchema>;
export type ContextSensitivity = Static<typeof ContextSensitivitySchema>;
export type EvidenceReference = Static<typeof EvidenceReferenceSchema>;
export type TraceNode = Static<typeof TraceNodeSchema>;
export type ObservedEdge = Static<typeof ObservedEdgeSchema>;
export type ContextEdge = Static<typeof ContextEdgeSchema>;
export type VerifiedEdge = Static<typeof VerifiedEdgeSchema>;
export type TraceEdge = Static<typeof TraceEdgeSchema>;
export type Trace = Static<typeof TraceSchema>;
export type TraceArtifact = Static<typeof TraceArtifactSchema>;
