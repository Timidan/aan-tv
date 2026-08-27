import { Type, type Static, type TSchema } from '@sinclair/typebox';

import {
  ProjectionRecordRefSchema,
  RawRecordRefSchema,
} from '../identity/index.js';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});
const TraceIdSchema = Type.String({ pattern: '^(?:trace|cluster)_[a-f0-9]{64}$' });
const WindowIdSchema = Type.String({ pattern: '^window_[a-f0-9]{64}$' });
const EvidenceRefIdSchema = Type.String({ pattern: '^evidence_[a-f0-9]{64}$' });
const ActorAddressSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const ActorNodeIdSchema = Type.String({ pattern: '^actor_[a-f0-9]{64}$' });
const MessageNodeIdSchema = Type.String({ pattern: '^message_[a-f0-9]{64}$' });
const EdgeIdSchema = Type.String({ pattern: '^edge_[a-f0-9]{64}$' });
const ObservationIdSchema = Type.String({ pattern: '^obs_[a-f0-9]{64}$' });
const SignalObservationIdSchema = Type.String({ pattern: '^signal_[a-f0-9]{64}$' });
const LimitationIdSchema = Type.String({ pattern: '^limitation_[a-f0-9]{64}$' });
const ClaimIdSchema = Type.String({ pattern: '^claim_[a-f0-9]{64}$' });
const SentenceIdSchema = Type.String({ pattern: '^sentence_[a-f0-9]{64}$' });
const ExplanationIdSchema = Type.String({ pattern: '^explanation_[a-f0-9]{64}$' });

const WindowKindSchema = Type.Union([
  Type.Literal('current'),
  Type.Literal('previous'),
]);

const TraceSubjectSchema = Type.Object({
  kind: Type.Literal('trace'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  trace_kind: Type.Union([
    Type.Literal('observed_trace'),
    Type.Literal('context_cluster'),
    Type.Literal('verified_trace'),
    Type.Literal('mixed_trace'),
  ]),
  window_kind: WindowKindSchema,
}, { additionalProperties: false });

const NetworkWindowSubjectSchema = Type.Object({
  kind: Type.Literal('network_window'),
  window_id: WindowIdSchema,
  window_kind: WindowKindSchema,
  start: IsoTimestampSchema,
  end: IsoTimestampSchema,
}, { additionalProperties: false });

export const ExplanationSubjectSchema = Type.Union([
  TraceSubjectSchema,
  NetworkWindowSubjectSchema,
]);

const TraceEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  trace_kind: Type.Union([
    Type.Literal('observed_trace'),
    Type.Literal('context_cluster'),
    Type.Literal('verified_trace'),
    Type.Literal('mixed_trace'),
  ]),
  window_kind: WindowKindSchema,
}, { additionalProperties: false });

const ObservationEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('observation'),
  observation_id: ObservationIdSchema,
  observation_fact_sha256: Sha256Schema,
  window_kind: WindowKindSchema,
  observed_at: IsoTimestampSchema,
  raw_locator: ProjectionRecordRefSchema,
}, { additionalProperties: false });

const TraceActorNodeEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace_node'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  node_id: ActorNodeIdSchema,
  node_kind: Type.Literal('actor'),
  address: ActorAddressSchema,
  observation_id: Type.Null(),
}, { additionalProperties: false });

const TraceMessageNodeEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace_node'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  node_id: MessageNodeIdSchema,
  node_kind: Type.Literal('message_observation'),
  address: Type.Null(),
  observation_id: ObservationIdSchema,
}, { additionalProperties: false });

const ObservedTraceEdgeEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace_edge'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  edge_id: EdgeIdSchema,
  edge_class: Type.Literal('observed'),
  relationship: Type.Union([
    Type.Literal('projected_source'),
    Type.Literal('projected_target'),
  ]),
}, { additionalProperties: false });

const ContextTraceEdgeEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace_edge'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  edge_id: EdgeIdSchema,
  edge_class: Type.Literal('context'),
  relationship: Type.Literal('same_context_window'),
}, { additionalProperties: false });

const VerifiedTraceEdgeEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('trace_edge'),
  trace_id: TraceIdSchema,
  trace_sha256: Sha256Schema,
  edge_id: EdgeIdSchema,
  edge_class: Type.Literal('verified'),
  relationship: Type.Union([
    Type.Literal('message_lineage'),
    Type.Literal('reply_reference'),
  ]),
}, { additionalProperties: false });

const RegistryDeclarationEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('registry_declaration'),
  program_id: ActorAddressSchema,
  declared_owner: ActorAddressSchema,
  declared_handle: Type.String({ minLength: 1 }),
  raw_locator: RawRecordRefSchema,
}, { additionalProperties: false });

const ExplainableSignalMetricSchema = Type.Union([
  Type.Literal('registry_profile_update_events'),
  Type.Literal('identity_card_expression_events'),
  Type.Literal('chat_messages'),
  Type.Literal('board_announcements'),
  Type.Literal('review_expression_events'),
  Type.Literal('distinct_expressing_applications'),
]);

function measuredSignalEvidenceSchema<const Family extends 'activity' | 'connectivity'>(
  family: Family,
  metric: TSchema,
) {
  return Type.Object({
    evidence_ref_id: EvidenceRefIdSchema,
    kind: Type.Literal('signal'),
    signal_observation_id: SignalObservationIdSchema,
    signal_sha256: Sha256Schema,
    family: Type.Literal(family),
    metric,
    window_kind: WindowKindSchema,
    state: Type.Literal('measured'),
    value: Type.Integer({ minimum: 0 }),
    reason_code: Type.Null(),
  }, { additionalProperties: false });
}

const MeasuredSignalEvidenceSchema = Type.Union([
  measuredSignalEvidenceSchema('activity', Type.Union([
    Type.Literal('queued_message_observations'),
    Type.Literal('registered_application_participants'),
  ])),
  measuredSignalEvidenceSchema('connectivity', Type.Union([
    Type.Literal('distinct_directed_application_pairs'),
    Type.Literal('weak_component_count'),
    Type.Literal('largest_weak_component_size'),
  ])),
]);

const UnavailableExpressionSignalEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('signal'),
  signal_observation_id: SignalObservationIdSchema,
  signal_sha256: Sha256Schema,
  family: Type.Literal('expression'),
  metric: ExplainableSignalMetricSchema,
  window_kind: WindowKindSchema,
  state: Type.Literal('unavailable'),
  value: Type.Null(),
  reason_code: Type.Literal('expression_source_not_in_capture_contract'),
}, { additionalProperties: false });

const CaptureWindowEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('capture_window'),
  window_id: WindowIdSchema,
  window_kind: WindowKindSchema,
  start: IsoTimestampSchema,
  end: IsoTimestampSchema,
  duration_ms: Type.Literal(1_209_600_000),
  interval_semantics: Type.Literal('half_open'),
}, { additionalProperties: false });

const MethodEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('method'),
  method_name: Type.Union([
    Type.Literal('trace'),
    Type.Literal('observation'),
    Type.Literal('explanation'),
  ]),
  method_version: Type.Union([
    Type.Literal('trace-v1'),
    Type.Literal('observation-v1'),
    Type.Literal('explanation-v1'),
  ]),
  method_config_sha256: Sha256Schema,
}, { additionalProperties: false });

const CapabilityEvidenceSchema = Type.Object({
  evidence_ref_id: EvidenceRefIdSchema,
  kind: Type.Literal('capability'),
  capability_contract_sha256: Sha256Schema,
  capability_key: Type.Union([
    Type.Literal('registry.declarations'),
    Type.Literal('interaction.queued_edge'),
    Type.Literal('interaction.method'),
    Type.Literal('interaction.value'),
    Type.Literal('interaction.payload'),
    Type.Literal('interaction.reply_reference'),
    Type.Literal('interaction.outcome'),
    Type.Literal('interaction.causality'),
    Type.Literal('interaction.row_finality'),
  ]),
  state: Type.Union([
    Type.Literal('available'),
    Type.Literal('unavailable'),
    Type.Literal('ambiguous'),
    Type.Literal('probe_failed'),
  ]),
  reason_code: Type.String({ pattern: '^[a-z][a-z0-9_]*$' }),
}, { additionalProperties: false });

export const ExplanationEvidenceSchema = Type.Union([
  TraceEvidenceSchema,
  ObservationEvidenceSchema,
  TraceActorNodeEvidenceSchema,
  TraceMessageNodeEvidenceSchema,
  ObservedTraceEdgeEvidenceSchema,
  ContextTraceEdgeEvidenceSchema,
  VerifiedTraceEdgeEvidenceSchema,
  RegistryDeclarationEvidenceSchema,
  MeasuredSignalEvidenceSchema,
  UnavailableExpressionSignalEvidenceSchema,
  CaptureWindowEvidenceSchema,
  MethodEvidenceSchema,
  CapabilityEvidenceSchema,
]);

export const EXPLANATION_LIMITATION_TEXT = {
  queued_projection_not_execution:
    'A queued-message projection is an observation, not proof of program execution.',
  outcome_not_exposed:
    'The captured source does not expose execution outcomes.',
  reply_reference_not_exposed:
    'The captured source does not expose reply references.',
  causality_not_exposed:
    'The captured source does not expose cross-message causality.',
  payload_not_exposed:
    'The captured source does not expose message payloads.',
  method_not_populated:
    'The captured method field is not populated.',
  value_not_populated:
    'The captured value field is not populated.',
  participant_declaration_absent:
    'No captured registry declaration identifies this participant.',
  context_grouping_not_lineage:
    'Context grouping records proximity under the reviewed rule, not verified lineage.',
  window_bounded:
    'This explanation is limited to the named captured window.',
  quiet_window_not_all_time_inactivity:
    'A measured quiet window is not a claim of all-time inactivity.',
  declared_owner_relation_only:
    'Same-owner wording refers only to captured registry declarations.',
  expression_source_not_captured:
    'Expression is unavailable because it is outside the capture contract.',
  weak_connectivity_only:
    'Weak components describe observed direction-agnostic connectivity, not coordination or quality.',
} as const;

function limitationSchema<
  const Code extends keyof typeof EXPLANATION_LIMITATION_TEXT,
>(code: Code) {
  return Type.Object({
    limitation_id: LimitationIdSchema,
    code: Type.Literal(code),
    text: Type.Literal(EXPLANATION_LIMITATION_TEXT[code]),
    evidence_ref_ids: Type.Array(EvidenceRefIdSchema, {
      minItems: 1,
      uniqueItems: true,
    }),
  }, { additionalProperties: false });
}

export const ExplanationLimitationSchema = Type.Union([
  limitationSchema('queued_projection_not_execution'),
  limitationSchema('outcome_not_exposed'),
  limitationSchema('reply_reference_not_exposed'),
  limitationSchema('causality_not_exposed'),
  limitationSchema('payload_not_exposed'),
  limitationSchema('method_not_populated'),
  limitationSchema('value_not_populated'),
  limitationSchema('participant_declaration_absent'),
  limitationSchema('context_grouping_not_lineage'),
  limitationSchema('window_bounded'),
  limitationSchema('quiet_window_not_all_time_inactivity'),
  limitationSchema('declared_owner_relation_only'),
  limitationSchema('expression_source_not_captured'),
  limitationSchema('weak_connectivity_only'),
]);

const IdentityStateSchema = Type.Union([
  Type.Literal('registry_application'),
  Type.Literal('canonical_network_program'),
  Type.Literal('unknown'),
]);

const DeclaredLabelSchema = Type.Union([
  Type.Object({
    value: Type.String({ minLength: 1 }),
    basis: Type.Literal('captured_registry_declaration'),
    evidence_ref_id: EvidenceRefIdSchema,
  }, { additionalProperties: false }),
  Type.Null(),
]);

export const ExplanationActorSchema = Type.Object({
  actor_node_id: ActorNodeIdSchema,
  address: ActorAddressSchema,
  identity_state: IdentityStateSchema,
  declared_label: DeclaredLabelSchema,
}, { additionalProperties: false });

const WindowFactFields = {
  window_id: WindowIdSchema,
  window_kind: WindowKindSchema,
  start: IsoTimestampSchema,
  end: IsoTimestampSchema,
};

const TraceOverviewFactsSchema = Type.Object({
  trace_id: TraceIdSchema,
  trace_kind: Type.Union([
    Type.Literal('observed_trace'),
    Type.Literal('context_cluster'),
    Type.Literal('verified_trace'),
    Type.Literal('mixed_trace'),
  ]),
  window_kind: WindowKindSchema,
  observation_count: Type.Integer({ minimum: 1 }),
  actor_count: Type.Integer({ minimum: 1 }),
  observed_edge_count: Type.Integer({ minimum: 2 }),
  context_edge_count: Type.Integer({ minimum: 0 }),
  verified_edge_count: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false });

const QueuedObservationFactsSchema = Type.Object({
  observation_id: ObservationIdSchema,
  message_node_id: MessageNodeIdSchema,
  observed_at: IsoTimestampSchema,
  source: ExplanationActorSchema,
  target: ExplanationActorSchema,
}, { additionalProperties: false });

const FanOutFactsSchema = Type.Object({
  source: ExplanationActorSchema,
  observation_count: Type.Integer({ minimum: 2 }),
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 2,
    uniqueItems: true,
  }),
  distinct_target_count: Type.Integer({ minimum: 2 }),
  targets: Type.Array(ExplanationActorSchema, { minItems: 2 }),
}, { additionalProperties: false });

const FanInFactsSchema = Type.Object({
  target: ExplanationActorSchema,
  observation_count: Type.Integer({ minimum: 2 }),
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 2,
    uniqueItems: true,
  }),
  distinct_source_count: Type.Integer({ minimum: 2 }),
  sources: Type.Array(ExplanationActorSchema, { minItems: 2 }),
}, { additionalProperties: false });

const DirectedPairFactSchema = Type.Object({
  source_application_id: ActorAddressSchema,
  target_application_id: ActorAddressSchema,
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const DirectedCycleWitnessFactsSchema = Type.Object({
  application_ids: Type.Array(ActorAddressSchema, { minItems: 2 }),
  directed_pairs: Type.Array(DirectedPairFactSchema, { minItems: 1 }),
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const RepeatedDirectedPairFactsSchema = Type.Object({
  source: ExplanationActorSchema,
  target: ExplanationActorSchema,
  observation_count: Type.Integer({ minimum: 2 }),
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 2,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const UnknownParticipantFactsSchema = Type.Object({
  actor: ExplanationActorSchema,
  roles: Type.Array(Type.Union([
    Type.Literal('source'),
    Type.Literal('target'),
  ]), { minItems: 1, maxItems: 2, uniqueItems: true }),
  observation_ids: Type.Array(ObservationIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const ContextLinkSchema = Type.Object({
  from_observation_id: ObservationIdSchema,
  to_observation_id: ObservationIdSchema,
  adjacent_gap_ms: Type.Integer({ minimum: 0, maximum: 300_000 }),
  shared_registered_program_ids: Type.Array(ActorAddressSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const ContextGroupingFactsSchema = Type.Union([
  Type.Object({
    grouping_state: Type.Literal('method_grouped'),
    rule_id: Type.Literal('shared-registered-program-time-v1'),
    ordered_observation_ids: Type.Array(ObservationIdSchema, {
      minItems: 2,
      uniqueItems: true,
    }),
    links: Type.Array(ContextLinkSchema, { minItems: 1 }),
    verified_lineage: Type.Literal(false),
  }, { additionalProperties: false }),
  Type.Object({
    grouping_state: Type.Literal('not_grouped'),
    rule_id: Type.Null(),
    ordered_observation_ids: Type.Array(ObservationIdSchema, {
      minItems: 1,
      uniqueItems: true,
    }),
    links: Type.Array(ContextLinkSchema, { maxItems: 0 }),
    verified_lineage: Type.Literal(false),
  }, { additionalProperties: false }),
]);

const WindowSummaryFactsSchema = Type.Object({
  ...WindowFactFields,
  queued_message_observation_count: Type.Integer({ minimum: 0 }),
  registered_application_participant_count: Type.Integer({ minimum: 0 }),
  distinct_directed_application_pair_count: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false });

const QuietWindowFactsSchema = Type.Object({
  ...WindowFactFields,
  queued_message_observation_count: Type.Literal(0),
  measurement_state: Type.Literal('measured_zero'),
}, { additionalProperties: false });

const WeakComponentSchema = Type.Object({
  application_ids: Type.Array(ActorAddressSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

const WeakComponentsFactsSchema = Type.Object({
  ...WindowFactFields,
  component_count: Type.Integer({ minimum: 0 }),
  largest_component_size: Type.Integer({ minimum: 0 }),
  participating_application_count: Type.Integer({ minimum: 0 }),
  components: Type.Array(WeakComponentSchema),
}, { additionalProperties: false });

const SameDeclaredOwnerFactsSchema = Type.Object({
  observation_id: ObservationIdSchema,
  source: ExplanationActorSchema,
  target: ExplanationActorSchema,
  declared_owner: ActorAddressSchema,
  semantic_scope: Type.Literal('registry_declaration_only'),
}, { additionalProperties: false });

const ExpressionUnavailableFactsSchema = Type.Object({
  ...WindowFactFields,
  metric: Type.Union([
    Type.Literal('registry_profile_update_events'),
    Type.Literal('identity_card_expression_events'),
    Type.Literal('chat_messages'),
    Type.Literal('board_announcements'),
    Type.Literal('review_expression_events'),
    Type.Literal('distinct_expressing_applications'),
  ]),
  state: Type.Literal('unavailable'),
  value: Type.Null(),
  reason_code: Type.Literal('expression_source_not_in_capture_contract'),
}, { additionalProperties: false });

function claimSchema<
  const Kind extends string,
  const Facts extends TSchema,
>(kind: Kind, facts: Facts) {
  return Type.Object({
    claim_id: ClaimIdSchema,
    claim_sha256: Sha256Schema,
    kind: Type.Literal(kind),
    facts,
    evidence_ref_ids: Type.Array(EvidenceRefIdSchema, {
      minItems: 1,
      uniqueItems: true,
    }),
    limitation_ids: Type.Array(LimitationIdSchema, {
      minItems: 1,
      uniqueItems: true,
    }),
  }, { additionalProperties: false });
}

export const ExplanationClaimSchema = Type.Union([
  claimSchema('trace_overview', TraceOverviewFactsSchema),
  claimSchema('queued_observation', QueuedObservationFactsSchema),
  claimSchema('fan_out', FanOutFactsSchema),
  claimSchema('fan_in', FanInFactsSchema),
  claimSchema('directed_cycle_witness', DirectedCycleWitnessFactsSchema),
  claimSchema('repeated_directed_pair', RepeatedDirectedPairFactsSchema),
  claimSchema('unknown_participant', UnknownParticipantFactsSchema),
  claimSchema('context_grouping', ContextGroupingFactsSchema),
  claimSchema('window_summary', WindowSummaryFactsSchema),
  claimSchema('quiet_window', QuietWindowFactsSchema),
  claimSchema('weak_components', WeakComponentsFactsSchema),
  claimSchema('same_declared_owner', SameDeclaredOwnerFactsSchema),
  claimSchema('expression_unavailable', ExpressionUnavailableFactsSchema),
]);

const ExplanationTemplateIdSchema = Type.Union([
  Type.Literal('normal-user-trace-overview-v1'),
  Type.Literal('normal-user-queued-observation-v1'),
  Type.Literal('normal-user-fan-out-v1'),
  Type.Literal('normal-user-fan-in-v1'),
  Type.Literal('normal-user-directed-cycle-witness-v1'),
  Type.Literal('normal-user-repeated-directed-pair-v1'),
  Type.Literal('normal-user-unknown-participant-v1'),
  Type.Literal('normal-user-context-grouping-v1'),
  Type.Literal('normal-user-window-summary-v1'),
  Type.Literal('normal-user-quiet-window-v1'),
  Type.Literal('normal-user-weak-components-v1'),
  Type.Literal('normal-user-same-declared-owner-v1'),
  Type.Literal('normal-user-expression-unavailable-v1'),
  Type.Literal('developer-trace-overview-v1'),
  Type.Literal('developer-queued-observation-v1'),
  Type.Literal('developer-fan-out-v1'),
  Type.Literal('developer-fan-in-v1'),
  Type.Literal('developer-directed-cycle-witness-v1'),
  Type.Literal('developer-repeated-directed-pair-v1'),
  Type.Literal('developer-unknown-participant-v1'),
  Type.Literal('developer-context-grouping-v1'),
  Type.Literal('developer-window-summary-v1'),
  Type.Literal('developer-quiet-window-v1'),
  Type.Literal('developer-weak-components-v1'),
  Type.Literal('developer-same-declared-owner-v1'),
  Type.Literal('developer-expression-unavailable-v1'),
]);

function identifierSegmentSchema<const IdentifierKind extends string>(
  identifierKind: IdentifierKind,
  value: TSchema,
) {
  return Type.Object({
    kind: Type.Literal('controlled'),
    value_kind: Type.Literal('identifier'),
    identifier_kind: Type.Literal(identifierKind),
    value,
  }, { additionalProperties: false });
}

const ControlledIdentifierSegmentSchema = Type.Union([
  identifierSegmentSchema('actor_address', ActorAddressSchema),
  identifierSegmentSchema('actor_node_id', ActorNodeIdSchema),
  identifierSegmentSchema('message_node_id', MessageNodeIdSchema),
  identifierSegmentSchema('observation_id', ObservationIdSchema),
  identifierSegmentSchema('trace_id', TraceIdSchema),
  identifierSegmentSchema('window_id', WindowIdSchema),
  identifierSegmentSchema('edge_id', EdgeIdSchema),
  identifierSegmentSchema('signal_observation_id', SignalObservationIdSchema),
]);

const ControlledCountSegmentSchema = Type.Object({
  kind: Type.Literal('controlled'),
  value_kind: Type.Literal('count'),
  value: Type.Integer({ minimum: 0 }),
  unit: Type.Union([
    Type.Literal('queued_message_observations'),
    Type.Literal('registered_applications'),
    Type.Literal('participants'),
    Type.Literal('distinct_sources'),
    Type.Literal('distinct_targets'),
    Type.Literal('directed_pairs'),
    Type.Literal('weak_components'),
    Type.Literal('observed_edges'),
    Type.Literal('context_edges'),
    Type.Literal('verified_edges'),
  ]),
}, { additionalProperties: false });

const ControlledTimestampSegmentSchema = Type.Object({
  kind: Type.Literal('controlled'),
  value_kind: Type.Literal('timestamp'),
  value: IsoTimestampSchema,
  role: Type.Union([
    Type.Literal('observed_at'),
    Type.Literal('window_start'),
    Type.Literal('window_end'),
  ]),
}, { additionalProperties: false });

const ControlledDurationSegmentSchema = Type.Object({
  kind: Type.Literal('controlled'),
  value_kind: Type.Literal('duration_ms'),
  value: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false });

const ControlledTermSegmentSchema = Type.Object({
  kind: Type.Literal('controlled'),
  value_kind: Type.Literal('term'),
  value: Type.Union([
    Type.Literal('current'),
    Type.Literal('previous'),
    Type.Literal('observed_trace'),
    Type.Literal('context_cluster'),
    Type.Literal('verified_trace'),
    Type.Literal('mixed_trace'),
    Type.Literal('registry_application'),
    Type.Literal('canonical_network_program'),
    Type.Literal('unknown'),
    Type.Literal('measured_zero'),
    Type.Literal('unavailable'),
    Type.Literal('source'),
    Type.Literal('target'),
    Type.Literal('registry_profile_update_events'),
    Type.Literal('identity_card_expression_events'),
    Type.Literal('chat_messages'),
    Type.Literal('board_announcements'),
    Type.Literal('review_expression_events'),
    Type.Literal('distinct_expressing_applications'),
  ]),
}, { additionalProperties: false });

const QuotedSourceSegmentSchema = Type.Object({
  kind: Type.Literal('quoted_source'),
  source_field: Type.Union([
    Type.Literal('declared_handle'),
    Type.Literal('projected_handle'),
  ]),
  value: Type.String({ minLength: 1 }),
  evidence_ref_id: EvidenceRefIdSchema,
}, { additionalProperties: false });

export const ExplanationSentenceSegmentSchema = Type.Union([
  ControlledIdentifierSegmentSchema,
  ControlledCountSegmentSchema,
  ControlledTimestampSegmentSchema,
  ControlledDurationSegmentSchema,
  ControlledTermSegmentSchema,
  QuotedSourceSegmentSchema,
]);

export const RenderedSentenceSchema = Type.Object({
  sentence_id: SentenceIdSchema,
  claim_id: ClaimIdSchema,
  template_id: ExplanationTemplateIdSchema,
  segments: Type.Array(ExplanationSentenceSegmentSchema, { minItems: 1 }),
  text: Type.String({ minLength: 1 }),
  evidence_ref_ids: Type.Array(EvidenceRefIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
  limitation_ids: Type.Array(LimitationIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

export const NormalUserExplanationViewSchema = Type.Object({
  audience: Type.Literal('normal_user'),
  sections: Type.Object({
    summary: Type.Array(RenderedSentenceSchema, { minItems: 1 }),
    timeline: Type.Array(RenderedSentenceSchema),
    unknowns: Type.Array(RenderedSentenceSchema, { minItems: 1 }),
  }, { additionalProperties: false }),
}, { additionalProperties: false });

export const DeveloperExplanationViewSchema = Type.Object({
  audience: Type.Literal('developer'),
  sections: Type.Object({
    summary: Type.Array(RenderedSentenceSchema, { minItems: 1 }),
    graph: Type.Array(RenderedSentenceSchema),
    timeline: Type.Array(RenderedSentenceSchema),
    technical: Type.Array(RenderedSentenceSchema, { minItems: 1 }),
    unknowns: Type.Array(RenderedSentenceSchema, { minItems: 1 }),
  }, { additionalProperties: false }),
}, { additionalProperties: false });

export const ExplanationSchema = Type.Object({
  explanation_id: ExplanationIdSchema,
  explanation_sha256: Sha256Schema,
  subject: ExplanationSubjectSchema,
  evidence_catalog: Type.Array(ExplanationEvidenceSchema, { minItems: 1 }),
  limitations: Type.Array(ExplanationLimitationSchema, { minItems: 1 }),
  claims: Type.Array(ExplanationClaimSchema, { minItems: 1 }),
  views: Type.Object({
    normal_user: NormalUserExplanationViewSchema,
    developer: DeveloperExplanationViewSchema,
  }, { additionalProperties: false }),
}, { additionalProperties: false });

export const ExplanationArtifactSchema = Type.Object({
  schema_version: Type.Literal(1),
  explanation_method_version: Type.Literal('explanation-v1'),
  method_config_sha256: Sha256Schema,
  attempt_id: Type.String({ minLength: 1 }),
  normalization_input_sha256: Sha256Schema,
  trace_semantic_sha256: Sha256Schema,
  observation_semantic_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
  explanation_input_sha256: Sha256Schema,
  explanations: Type.Array(ExplanationSchema),
  semantic_sha256: Sha256Schema,
}, {
  $id: 'https://aan.tv/schemas/explanation.schema.json',
  additionalProperties: false,
});

const ForbiddenExplanationTokens = new Set([
  'composite',
  'composites',
  'heat',
  'judgment',
  'judgments',
  'judgement',
  'judgements',
  'score',
  'scores',
  'rating',
  'ratings',
  'tier',
  'tiers',
  'rank',
  'ranks',
  'trust',
  'trusts',
]);

function explanationTokens(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((item) => item.length > 0);
}

function containsForbiddenExplanationConcept(value: string): boolean {
  return explanationTokens(value)
    .some((item) => ForbiddenExplanationTokens.has(item));
}

export function assertNeutralExplanationVocabulary(value: unknown): void {
  function controlledSentenceText(
    text: string,
    segments: unknown,
  ): string {
    if (!Array.isArray(segments)) return text;
    let controlled = text;
    for (const segment of segments) {
      if (segment === null || typeof segment !== 'object') continue;
      const record = segment as Record<string, unknown>;
      if (record.kind !== 'quoted_source' || typeof record.value !== 'string') continue;
      const quoted = JSON.stringify(record.value);
      const htmlEscapedQuoted = quoted
        .replaceAll('<', '\\u003c')
        .replaceAll('>', '\\u003e')
        .replaceAll('&', '\\u0026');
      controlled = controlled
        .replaceAll(htmlEscapedQuoted, '')
        .replaceAll(quoted, '');
    }
    return controlled;
  }

  function visit(
    item: unknown,
    key: string | null,
    parentKind: unknown,
    parentBasis: unknown,
  ): void {
    if (typeof item === 'string') {
      const quotedSourceValue = key === 'value' && parentKind === 'quoted_source';
      const quotedDeclarationValue = key === 'value'
        && parentBasis === 'captured_registry_declaration';
      const capturedDeclaration = key === 'declared_handle';
      if (!quotedSourceValue
        && !quotedDeclarationValue
        && !capturedDeclaration
        && containsForbiddenExplanationConcept(item)) {
        throw new Error('Forbidden explanation vocabulary in controlled value: ' + item);
      }
      return;
    }
    if (Array.isArray(item)) {
      for (const member of item) visit(member, key, parentKind, parentBasis);
      return;
    }
    if (item === null || typeof item !== 'object') return;
    const record = item as Record<string, unknown>;
    for (const [property, member] of Object.entries(record)) {
      if (containsForbiddenExplanationConcept(property)) {
        throw new Error('Forbidden explanation vocabulary in property: ' + property);
      }
      if (property === 'text' && typeof member === 'string') {
        const controlled = controlledSentenceText(member, record.segments);
        if (containsForbiddenExplanationConcept(controlled)) {
          throw new Error(
            'Forbidden explanation vocabulary in controlled value: ' + controlled,
          );
        }
      } else {
        visit(member, property, record.kind, record.basis);
      }
    }
  }
  visit(value, null, null, null);
}

export type ExplanationSubject = Static<typeof ExplanationSubjectSchema>;
export type ExplanationEvidence = Static<typeof ExplanationEvidenceSchema>;
export type ExplanationLimitation = Static<typeof ExplanationLimitationSchema>;
export type ExplanationActor = Static<typeof ExplanationActorSchema>;
export type ExplanationClaim = Static<typeof ExplanationClaimSchema>;
export type ExplanationSentenceSegment = Static<typeof ExplanationSentenceSegmentSchema>;
export type RenderedSentence = Static<typeof RenderedSentenceSchema>;
export type NormalUserExplanationView = Static<typeof NormalUserExplanationViewSchema>;
export type DeveloperExplanationView = Static<typeof DeveloperExplanationViewSchema>;
export type Explanation = Static<typeof ExplanationSchema>;
export type ExplanationArtifact = Static<typeof ExplanationArtifactSchema>;
