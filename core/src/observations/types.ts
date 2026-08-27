import {
  Type,
  type Static,
  type TProperties,
  type TSchema,
} from '@sinclair/typebox';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const ActorIdSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});
const ObservationIdSchema = Type.String({ pattern: '^obs_[a-f0-9]{64}$' });
const SignalSeriesIdSchema = Type.String({ pattern: '^series_[a-f0-9]{64}$' });
const SignalObservationIdSchema = Type.String({ pattern: '^signal_[a-f0-9]{64}$' });

function observationWindowSchema<const Kind extends 'current' | 'previous'>(kind: Kind) {
  return Type.Object({
    window_kind: Type.Literal(kind),
    start: IsoTimestampSchema,
    end: IsoTimestampSchema,
    duration_ms: Type.Literal(1_209_600_000),
    interval_semantics: Type.Literal('half_open'),
  }, { additionalProperties: false });
}

const CurrentObservationWindowSchema = observationWindowSchema('current');
const PreviousObservationWindowSchema = observationWindowSchema('previous');

export const ObservationWindowSchema = Type.Union([
  CurrentObservationWindowSchema,
  PreviousObservationWindowSchema,
]);

export const ObservationWindowsSchema = Type.Object({
  current: CurrentObservationWindowSchema,
  previous: PreviousObservationWindowSchema,
}, { additionalProperties: false });

const RawSignalLensSchema = Type.Object({
  kind: Type.Literal('raw'),
}, { additionalProperties: false });

const RegistrySnapshotSignalLensSchema = Type.Object({
  kind: Type.Literal('registry_snapshot'),
}, { additionalProperties: false });

const RegistryLifecycleSignalLensSchema = Type.Object({
  kind: Type.Literal('registry_lifecycle'),
  lifecycle_status: Type.String({ minLength: 1 }),
}, { additionalProperties: false });

const UpstreamOriginSignalLensSchema = Type.Object({
  kind: Type.Literal('upstream_origin'),
  origin: Type.String({ minLength: 1 }),
}, { additionalProperties: false });

const DeclaredOwnerRelationSignalLensSchema = Type.Object({
  kind: Type.Literal('declared_owner_relation'),
  relation: Type.Union([
    Type.Literal('different'),
    Type.Literal('same'),
    Type.Literal('not_comparable'),
  ]),
}, { additionalProperties: false });

const DifferentDeclaredOwnerSignalLensSchema = Type.Object({
  kind: Type.Literal('different_declared_owner'),
}, { additionalProperties: false });

const SignalFilterSchema = Type.Object({
  universe: Type.Union([
    Type.Literal('captured_registry_applications'),
    Type.Literal('normalized_interaction_observations'),
    Type.Literal('registered_application_interactions'),
    Type.Literal('expression_capture_contract'),
    Type.Literal('paired_signal_observations'),
  ]),
  endpoint_scope: Type.Union([
    Type.Literal('all_observed_actors'),
    Type.Literal('registered_applications_only'),
    Type.Literal('registry_declarations'),
    Type.Null(),
  ]),
  origin: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
  declared_owner_relation: Type.Union([
    Type.Literal('different'),
    Type.Literal('same'),
    Type.Literal('not_comparable'),
    Type.Null(),
  ]),
}, { additionalProperties: false });

const FilterExclusionSchema = Type.Object({
  reason_code: Type.String({ minLength: 1 }),
  count: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false });

const MeasuredAccountingSchema = Type.Object({
  candidate_count: Type.Integer({ minimum: 0 }),
  included_count: Type.Integer({ minimum: 0 }),
  exclusions: Type.Array(FilterExclusionSchema),
}, { additionalProperties: false });

const UnavailableAccountingSchema = Type.Object({
  candidate_count: Type.Null(),
  included_count: Type.Null(),
  exclusions: Type.Array(FilterExclusionSchema, { maxItems: 0 }),
}, { additionalProperties: false });

export const CountMeasureSchema = Type.Object({
  kind: Type.Literal('count'),
  value: Type.Integer({ minimum: 0 }),
  numerator: Type.Integer({ minimum: 0 }),
  denominator: Type.Null(),
}, { additionalProperties: false });

export const RatioMeasureSchema = Type.Object({
  kind: Type.Literal('ratio'),
  value: Type.Object({
    numerator: Type.Integer({ minimum: 0 }),
    denominator: Type.Integer({ minimum: 1 }),
  }, { additionalProperties: false }),
  numerator: Type.Integer({ minimum: 0 }),
  denominator: Type.Integer({ minimum: 1 }),
}, { additionalProperties: false });

const DefinedRelativeDeltaSchema = Type.Object({
  state: Type.Literal('defined'),
  numerator: Type.Integer(),
  denominator: Type.Integer({ minimum: 1 }),
  value: Type.Object({
    numerator: Type.Integer(),
    denominator: Type.Integer({ minimum: 1 }),
  }, { additionalProperties: false }),
  reason_code: Type.Null(),
}, { additionalProperties: false });

const UndefinedRelativeDeltaSchema = Type.Object({
  state: Type.Literal('undefined'),
  numerator: Type.Integer(),
  denominator: Type.Literal(0),
  value: Type.Null(),
  reason_code: Type.Literal('zero_baseline'),
}, { additionalProperties: false });

const MembershipChangeSchema = Type.Union([
  Type.Object({
    entered: Type.Integer({ minimum: 0 }),
    retained: Type.Integer({ minimum: 0 }),
    exited: Type.Integer({ minimum: 0 }),
  }, { additionalProperties: false }),
  Type.Null(),
]);

export const ComparisonMeasureSchema = Type.Object({
  kind: Type.Literal('comparison'),
  current_signal_observation_id: SignalObservationIdSchema,
  previous_signal_observation_id: SignalObservationIdSchema,
  current_membership_set_sha256: Sha256Schema,
  previous_membership_set_sha256: Sha256Schema,
  current: Type.Integer({ minimum: 0 }),
  previous: Type.Integer({ minimum: 0 }),
  absolute_delta: Type.Integer(),
  comparison_kind: Type.Union([
    Type.Literal('increase'),
    Type.Literal('decrease'),
    Type.Literal('unchanged'),
    Type.Literal('both_zero'),
    Type.Literal('from_zero'),
  ]),
  relative_delta: Type.Union([
    DefinedRelativeDeltaSchema,
    UndefinedRelativeDeltaSchema,
  ]),
  membership_change: MembershipChangeSchema,
}, { additionalProperties: false });

export const UnavailableMeasureSchema = Type.Object({
  kind: Type.Literal('unavailable'),
  value: Type.Null(),
  numerator: Type.Null(),
  denominator: Type.Null(),
}, { additionalProperties: false });

const SignalBaseFields = {
  signal_series_id: SignalSeriesIdSchema,
  signal_observation_id: SignalObservationIdSchema,
  derivation_rule: Type.Object({
    name: Type.String({ pattern: '^[a-z][a-z0-9-]*$' }),
    version: Type.String({ pattern: '^[a-z][a-z0-9-]*-v[1-9][0-9]*$' }),
  }, { additionalProperties: false }),
  candidate_set_sha256: Sha256Schema,
  filter: SignalFilterSchema,
  evidence_refs: Type.Array(Type.String({ minLength: 1 }), {
    minItems: 1,
    uniqueItems: true,
  }),
  reason_codes: Type.Array(Type.String({ minLength: 1 }), {
    minItems: 1,
    uniqueItems: true,
  }),
  signal_sha256: Sha256Schema,
};

function measuredSignalRecord<
  const Coordinates extends TProperties,
  const Measure extends TSchema,
>(
  coordinates: Coordinates,
  measure: Measure,
) {
  return Type.Object({
    ...SignalBaseFields,
    ...coordinates,
    state: Type.Literal('measured'),
    measure,
    membership_set_sha256: Sha256Schema,
    accounting: MeasuredAccountingSchema,
  }, { additionalProperties: false });
}

function unavailableSignalRecord<const Coordinates extends TProperties>(
  coordinates: Coordinates,
) {
  return Type.Object({
    ...SignalBaseFields,
    ...coordinates,
    state: Type.Literal('unavailable'),
    measure: UnavailableMeasureSchema,
    membership_set_sha256: Type.Null(),
    accounting: UnavailableAccountingSchema,
  }, { additionalProperties: false });
}

function ratioOrUnavailableSignalRecord<const Coordinates extends TProperties>(
  coordinates: Coordinates,
) {
  return Type.Union([
    measuredSignalRecord(coordinates, RatioMeasureSchema),
    unavailableSignalRecord(coordinates),
  ]);
}

const CurrentOrPreviousWindowSchema = Type.Union([
  Type.Literal('current'),
  Type.Literal('previous'),
]);

const ExpressionMetricSchema = Type.Union([
  Type.Literal('registry_profile_update_events'),
  Type.Literal('identity_card_expression_events'),
  Type.Literal('chat_messages'),
  Type.Literal('board_announcements'),
  Type.Literal('review_expression_events'),
  Type.Literal('distinct_expressing_applications'),
]);

const ExpressionMomentumMetricSchema = Type.Union([
  Type.Literal('registry_profile_update_events_change'),
  Type.Literal('identity_card_expression_events_change'),
  Type.Literal('chat_messages_change'),
  Type.Literal('board_announcements_change'),
  Type.Literal('review_expression_events_change'),
  Type.Literal('distinct_expressing_applications_change'),
]);

export const SignalRecordSchema = Type.Union([
  measuredSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Union([
      Type.Literal('registered_applications'),
      Type.Literal('distinct_declared_owners'),
      Type.Literal('maximum_declared_owner_group_applications'),
    ]),
    window_kind: Type.Literal('snapshot'),
    lens: RegistrySnapshotSignalLensSchema,
  }, CountMeasureSchema),
  ratioOrUnavailableSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Literal('maximum_declared_owner_group_share'),
    window_kind: Type.Literal('snapshot'),
    lens: RegistrySnapshotSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Literal('lifecycle_applications'),
    window_kind: Type.Literal('snapshot'),
    lens: RegistryLifecycleSignalLensSchema,
  }, CountMeasureSchema),
  measuredSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Literal('registrations_with_registered_at_in_window'),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: RegistrySnapshotSignalLensSchema,
  }, CountMeasureSchema),
  unavailableSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Union([
      Type.Literal('population_at_previous_cutoff'),
      Type.Literal('lifecycle_distribution_at_previous_cutoff'),
    ]),
    window_kind: Type.Literal('previous'),
    lens: RegistrySnapshotSignalLensSchema,
  }),
  unavailableSignalRecord({
    family: Type.Literal('population'),
    metric: Type.Union([
      Type.Literal('lifecycle_transition_observations'),
      Type.Literal('net_registry_change'),
    ]),
    window_kind: Type.Literal('current_vs_previous'),
    lens: RegistrySnapshotSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('activity'),
    metric: Type.Union([
      Type.Literal('queued_message_observations'),
      Type.Literal('distinct_actor_callers'),
      Type.Literal('distinct_actor_callees'),
      Type.Literal('distinct_actor_participants'),
      Type.Literal('registered_application_participants'),
    ]),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: RawSignalLensSchema,
  }, CountMeasureSchema),
  ratioOrUnavailableSignalRecord({
    family: Type.Literal('activity'),
    metric: Type.Literal('registered_application_participation_share'),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: RawSignalLensSchema,
  }),
  unavailableSignalRecord({
    family: Type.Literal('activity'),
    metric: Type.Union([
      Type.Literal('source_suppressed_self_calls'),
      Type.Literal('source_excluded_outside_registered_scope'),
      Type.Literal('source_dual_role_origin_reclassification'),
    ]),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: RawSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('activity'),
    metric: Type.Literal('queued_message_observations'),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: UpstreamOriginSignalLensSchema,
  }, CountMeasureSchema),
  measuredSignalRecord({
    family: Type.Literal('activity'),
    metric: Type.Literal('queued_message_observations'),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: DeclaredOwnerRelationSignalLensSchema,
  }, CountMeasureSchema),
  measuredSignalRecord({
    family: Type.Literal('connectivity'),
    metric: Type.Union([
      Type.Literal('qualifying_registered_application_observations'),
      Type.Literal('distinct_directed_application_pairs'),
      Type.Literal('distinct_undirected_application_pairs'),
      Type.Literal('participating_registered_applications'),
      Type.Literal('weak_component_count'),
      Type.Literal('largest_weak_component_size'),
    ]),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: Type.Union([
      RawSignalLensSchema,
      DifferentDeclaredOwnerSignalLensSchema,
    ]),
  }, CountMeasureSchema),
  ratioOrUnavailableSignalRecord({
    family: Type.Literal('connectivity'),
    metric: Type.Literal('largest_component_share'),
    window_kind: CurrentOrPreviousWindowSchema,
    lens: Type.Union([
      RawSignalLensSchema,
      DifferentDeclaredOwnerSignalLensSchema,
    ]),
  }),
  unavailableSignalRecord({
    family: Type.Literal('expression'),
    metric: ExpressionMetricSchema,
    window_kind: CurrentOrPreviousWindowSchema,
    lens: RawSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('momentum'),
    metric: Type.Literal('registrations_with_registered_at_in_window_change'),
    window_kind: Type.Literal('current_vs_previous'),
    lens: RegistrySnapshotSignalLensSchema,
  }, ComparisonMeasureSchema),
  unavailableSignalRecord({
    family: Type.Literal('momentum'),
    metric: Type.Union([
      Type.Literal('registered_applications_change'),
      Type.Literal('lifecycle_applications_change'),
    ]),
    window_kind: Type.Literal('current_vs_previous'),
    lens: RegistrySnapshotSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('momentum'),
    metric: Type.Union([
      Type.Literal('queued_message_observations_change'),
      Type.Literal('registered_application_participants_change'),
      Type.Literal('distinct_directed_application_pairs_change'),
      Type.Literal('distinct_undirected_application_pairs_change'),
    ]),
    window_kind: Type.Literal('current_vs_previous'),
    lens: RawSignalLensSchema,
  }, ComparisonMeasureSchema),
  unavailableSignalRecord({
    family: Type.Literal('momentum'),
    metric: ExpressionMomentumMetricSchema,
    window_kind: Type.Literal('current_vs_previous'),
    lens: RawSignalLensSchema,
  }),
  measuredSignalRecord({
    family: Type.Literal('momentum'),
    metric: Type.Literal('queued_message_observations_change'),
    window_kind: Type.Literal('current_vs_previous'),
    lens: UpstreamOriginSignalLensSchema,
  }, ComparisonMeasureSchema),
  measuredSignalRecord({
    family: Type.Literal('momentum'),
    metric: Type.Union([
      Type.Literal('different_declared_owner_directed_pairs_change'),
      Type.Literal('different_declared_owner_undirected_pairs_change'),
    ]),
    window_kind: Type.Literal('current_vs_previous'),
    lens: DifferentDeclaredOwnerSignalLensSchema,
  }, ComparisonMeasureSchema),
], { $id: 'https://aan.tv/schemas/signal-record.schema.json' });

const ArtifactAnchorFields = {
  schema_version: Type.Literal(1),
  observation_method_version: Type.Literal('observation-v1'),
  method_config_sha256: Sha256Schema,
  source_id: Type.Literal('vara-agent-network'),
  attempt_id: Type.String({ minLength: 1 }),
  evidence_observed_at: IsoTimestampSchema,
  evidence_cutoff_block: Type.Integer({ minimum: 0 }),
  normalization_input_sha256: Sha256Schema,
  identity_input_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
  observation_input_sha256: Sha256Schema,
  windows: ObservationWindowsSchema,
};

export const SignalsArtifactSchema = Type.Object({
  ...ArtifactAnchorFields,
  artifact_kind: Type.Literal('signals'),
  signals: Type.Array(SignalRecordSchema),
  semantic_sha256: Sha256Schema,
}, {
  $id: 'https://aan.tv/schemas/signals.schema.json',
  additionalProperties: false,
});

function agentWindowObservationSchema<const Kind extends 'current' | 'previous'>(kind: Kind) {
  return Type.Object({
    window_kind: Type.Literal(kind),
    outgoing_queued_observations: Type.Integer({ minimum: 0 }),
    incoming_queued_observations: Type.Integer({ minimum: 0 }),
    incident_observations: Type.Integer({ minimum: 0 }),
    distinct_registered_application_counterparts: Type.Integer({ minimum: 0 }),
    different_declared_owner_observations: Type.Integer({ minimum: 0 }),
    observation_ids: Type.Array(ObservationIdSchema, { uniqueItems: true }),
  }, { additionalProperties: false });
}

const CurrentAgentWindowObservationSchema = agentWindowObservationSchema('current');
const PreviousAgentWindowObservationSchema = agentWindowObservationSchema('previous');

const LatestBoundedObservationSchema = Type.Union([
  Type.Object({
    state: Type.Literal('observed_in_captured_windows'),
    observation_id: ObservationIdSchema,
    observed_at: IsoTimestampSchema,
    window_kind: Type.Union([Type.Literal('current'), Type.Literal('previous')]),
  }, { additionalProperties: false }),
  Type.Object({
    state: Type.Literal('none_in_captured_windows'),
    observation_id: Type.Null(),
    observed_at: Type.Null(),
    window_kind: Type.Null(),
  }, { additionalProperties: false }),
]);

export const NetworkSnapshotAgentSchema = Type.Object({
  program_id: ActorIdSchema,
  declared_handle: Type.String({ minLength: 1 }),
  declared_owner: ActorIdSchema,
  lifecycle_status: Type.String({ minLength: 1 }),
  declaration_evidence_ref: Type.String({ minLength: 1 }),
  current: CurrentAgentWindowObservationSchema,
  previous: PreviousAgentWindowObservationSchema,
  latest_bounded_observation: LatestBoundedObservationSchema,
  all_time_last_observed: Type.Object({
    state: Type.Literal('unavailable'),
    observed_at: Type.Null(),
    reason_code: Type.Literal('per_agent_all_time_history_not_captured'),
  }, { additionalProperties: false }),
}, { additionalProperties: false });

const GlobalHistoricalContextSchema = Type.Union([
  Type.Object({
    state: Type.Literal('available'),
    scope: Type.Literal('network_global'),
    basis: Type.Literal('captured_global_latest_projection'),
    eligible_for_counts: Type.Literal(false),
    eligible_for_clustering: Type.Literal(false),
    source_record_id: Type.String({ minLength: 1 }),
    observed_at: IsoTimestampSchema,
    matching_observation_id: Type.Union([ObservationIdSchema, Type.Null()]),
  }, { additionalProperties: false }),
  Type.Object({
    state: Type.Literal('unavailable'),
    scope: Type.Literal('network_global'),
    basis: Type.Literal('captured_global_latest_projection'),
    eligible_for_counts: Type.Literal(false),
    eligible_for_clustering: Type.Literal(false),
    source_record_id: Type.Null(),
    observed_at: Type.Null(),
    matching_observation_id: Type.Null(),
    reason_code: Type.Union([
      Type.Literal('no_global_historical_interaction_captured'),
      Type.Literal('global_historical_interaction_after_cutoff'),
    ]),
  }, { additionalProperties: false }),
]);

export const NetworkSnapshotArtifactSchema = Type.Object({
  ...ArtifactAnchorFields,
  artifact_kind: Type.Literal('network_snapshot'),
  signals_semantic_sha256: Sha256Schema,
  registered_application_count: Type.Integer({ minimum: 0 }),
  agents: Type.Array(NetworkSnapshotAgentSchema),
  historical_context: Type.Object({
    latest_interaction: GlobalHistoricalContextSchema,
  }, { additionalProperties: false }),
  semantic_sha256: Sha256Schema,
}, {
  $id: 'https://aan.tv/schemas/network-snapshot.schema.json',
  additionalProperties: false,
});

export const ObservationArtifactSchema = Type.Object({
  schema_version: Type.Literal(1),
  observation_method_version: Type.Literal('observation-v1'),
  attempt_id: Type.String({ minLength: 1 }),
  observation_input_sha256: Sha256Schema,
  signals: SignalsArtifactSchema,
  network_snapshot: NetworkSnapshotArtifactSchema,
  semantic_sha256: Sha256Schema,
}, {
  $id: 'https://aan.tv/schemas/observation-artifact.schema.json',
  additionalProperties: false,
});

const ForbiddenTokens = new Set([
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
const ControlledStringKeys = new Set([
  'family',
  'metric',
  'name',
  'version',
  'kind',
  'state',
  'window_kind',
  'reason_code',
  'reason_codes',
]);
const QuotedSourceKeys = new Set([
  'declared_handle',
  'declared_description',
  'lifecycle_status',
  'origin',
]);

function tokens(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((item) => item.length > 0);
}

function containsForbiddenConcept(value: string): boolean {
  const parts = tokens(value);
  return parts.some((part) => ForbiddenTokens.has(part))
    || (parts.includes('capability') && parts.includes('judgment'));
}

export function assertNeutralObservationVocabulary(value: unknown): void {
  function visit(item: unknown, key: string | null): void {
    if (typeof item === 'string') {
      if (key !== null
        && ControlledStringKeys.has(key)
        && !QuotedSourceKeys.has(key)
        && containsForbiddenConcept(item)) {
        throw new Error('Forbidden observation vocabulary in controlled value: ' + item);
      }
      return;
    }
    if (Array.isArray(item)) {
      for (const member of item) visit(member, key);
      return;
    }
    if (item === null || typeof item !== 'object') return;
    for (const [property, member] of Object.entries(item)) {
      if (containsForbiddenConcept(property)) {
        throw new Error('Forbidden observation vocabulary in property: ' + property);
      }
      visit(member, property);
    }
  }
  visit(value, null);
}

export type ObservationWindow = Static<typeof ObservationWindowSchema>;
export type ObservationWindows = Static<typeof ObservationWindowsSchema>;
export type CountMeasure = Static<typeof CountMeasureSchema>;
export type RatioMeasure = Static<typeof RatioMeasureSchema>;
export type ComparisonMeasure = Static<typeof ComparisonMeasureSchema>;
export type SignalRecord = Static<typeof SignalRecordSchema>;
export type SignalsArtifact = Static<typeof SignalsArtifactSchema>;
export type NetworkSnapshotAgent = Static<typeof NetworkSnapshotAgentSchema>;
export type NetworkSnapshotArtifact = Static<typeof NetworkSnapshotArtifactSchema>;
export type ObservationArtifact = Static<typeof ObservationArtifactSchema>;
