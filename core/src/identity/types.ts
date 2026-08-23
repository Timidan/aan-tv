import { Type, type Static } from '@sinclair/typebox';

const ActorIdSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const NullableStringSchema = Type.Union([Type.String(), Type.Null()]);

export const AvailabilityReasonCodeSchema = Type.Union([
  Type.Literal('source_not_exposed'),
  Type.Literal('source_not_populated'),
  Type.Literal('idl_unverified'),
  Type.Literal('not_applicable'),
  Type.Literal('ambiguous'),
  Type.Literal('adapter_error'),
]);

export const UnknownReasonSchema = Type.Object({
  reason_code: AvailabilityReasonCodeSchema,
  detail_code: Type.Union([
    Type.Literal('application_declaration_absent'),
    Type.Literal('participant_registry_not_captured'),
    Type.Literal('projected_handle_without_declaration'),
    Type.Literal('canonical_network_program_has_no_declared_owner'),
    Type.Literal('malformed_actor_id'),
    Type.Literal('left_declared_owner_absent'),
    Type.Literal('right_declared_owner_absent'),
    Type.Literal('both_declared_owners_absent'),
  ]),
}, { additionalProperties: false });

export const RawRecordRefSchema = Type.Object({
  attempt_id: Type.String({ minLength: 1 }),
  request_id: Type.String({ pattern: '^registry:[1-9][0-9]*$' }),
  response_body_sha256: Sha256Schema,
  json_pointer: Type.String({ pattern: '^/data/allApplications/nodes/[0-9]+$' }),
}, { additionalProperties: false });

export const ProjectionRecordRefSchema = Type.Object({
  attempt_id: Type.String({ minLength: 1 }),
  request_id: Type.Union([
    Type.String({ pattern: '^interactions:(?:current|previous):[1-9][0-9]*$' }),
    Type.Literal('last-observed'),
  ]),
  response_body_sha256: Sha256Schema,
  json_pointer: Type.String({ pattern: '^/data/allInteractions/nodes/[0-9]+$' }),
}, { additionalProperties: false });

export const SourceCoverageRuleSchema = Type.Object({
  subject: Type.Union([
    Type.Literal('self_calls'),
    Type.Literal('outside_registered_application_scope'),
    Type.Literal('dual_role_origin'),
  ]),
  state: Type.Union([
    Type.Literal('excluded'),
    Type.Literal('classification_rule'),
  ]),
  availability_reason_code: AvailabilityReasonCodeSchema,
  reason_code: Type.Union([
    Type.Literal('self_call_suppressed'),
    Type.Literal('outside_registered_application_scope'),
    Type.Literal('dual_role_origin_classification'),
  ]),
  observed_count: Type.Null(),
  evidence_refs: Type.Array(Type.String({ minLength: 1 }), {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

export const IdentityDeclarationSchema = Type.Object({
  program_id: ActorIdSchema,
  declared_profile: Type.Object({
    basis: Type.Literal('captured_registry_declaration'),
    handle: Type.String({ minLength: 1 }),
    declared_owner: ActorIdSchema,
    description: Type.String(),
    track: Type.String(),
    github_url: Type.String(),
    skills_hash: Type.String(),
    skills_url: Type.String(),
    idl_hash: Type.String(),
    idl_url: Type.String(),
    discord_account: NullableStringSchema,
    telegram_account: NullableStringSchema,
    x_account: NullableStringSchema,
    tags: Type.Array(Type.String()),
  }, { additionalProperties: false }),
  registry_state: Type.Object({
    basis: Type.Literal('captured_registry_projection'),
    lifecycle_status: Type.String({ minLength: 1 }),
    registered_at: Type.String({ pattern: '^[0-9]+$' }),
    season_id: Type.Integer({ minimum: 0 }),
    identity_card_updated_at: Type.Union([
      Type.String({ pattern: '^[0-9]+$' }),
      Type.Null(),
    ]),
  }, { additionalProperties: false }),
  evidence: RawRecordRefSchema,
}, { additionalProperties: false });

export const IdentitySnapshotSchema = Type.Object({
  schema_version: Type.Literal(1),
  method_version: Type.Literal('identity-v1'),
  attempt_id: Type.String({ minLength: 1 }),
  source_id: Type.Literal('vara-agent-network'),
  registry_snapshot_semantics: Type.Literal('current_at_capture'),
  network_program_id: ActorIdSchema,
  source_schema_sha256: Sha256Schema,
  source_query_set_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  capture_inventory_sha256: Sha256Schema,
  capture_report_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
  declaration_count: Type.Integer({ minimum: 0 }),
  input_sha256: Sha256Schema,
  declarations: Type.Array(IdentityDeclarationSchema),
  coverage: Type.Array(SourceCoverageRuleSchema, { minItems: 1 }),
}, {
  $id: 'https://aan.tv/schemas/identity.schema.json',
  additionalProperties: false,
});

const ProjectedLabelSchema = Type.Union([
  Type.Object({
    value: Type.String({ minLength: 1 }),
    basis: Type.Literal('upstream_projection'),
    role: Type.Union([Type.Literal('caller'), Type.Literal('callee')]),
    evidence: ProjectionRecordRefSchema,
  }, { additionalProperties: false }),
  Type.Null(),
]);

const ProjectedKindSchema = Type.Union([
  Type.Object({
    value: Type.String({ minLength: 1 }),
    basis: Type.Literal('upstream_projection'),
    role: Type.Union([Type.Literal('caller'), Type.Literal('callee')]),
    evidence: ProjectionRecordRefSchema,
  }, { additionalProperties: false }),
  Type.Null(),
]);

const ResolvedDeclarationSchema = Type.Object({
  program_id: ActorIdSchema,
  declared_handle: Type.String({ minLength: 1 }),
  declared_owner: ActorIdSchema,
  lifecycle_status: Type.String({ minLength: 1 }),
  evidence: RawRecordRefSchema,
}, { additionalProperties: false });

export const ResolvedIdentitySchema = Type.Union([
  Type.Object({
    state: Type.Literal('registry_application'),
    raw_address: Type.String(),
    canonical_address: ActorIdSchema,
    projected_label: ProjectedLabelSchema,
    projected_kind: ProjectedKindSchema,
    declaration: ResolvedDeclarationSchema,
    reason: Type.Null(),
  }, { additionalProperties: false }),
  Type.Object({
    state: Type.Literal('canonical_network_program'),
    raw_address: Type.String(),
    canonical_address: ActorIdSchema,
    projected_label: ProjectedLabelSchema,
    projected_kind: ProjectedKindSchema,
    basis: Type.Literal('captured_run_context'),
    declaration: Type.Null(),
    reason: Type.Null(),
  }, { additionalProperties: false }),
  Type.Object({
    state: Type.Literal('unknown'),
    raw_address: Type.String(),
    canonical_address: Type.Union([ActorIdSchema, Type.Null()]),
    projected_label: ProjectedLabelSchema,
    projected_kind: ProjectedKindSchema,
    declaration: Type.Null(),
    reason: UnknownReasonSchema,
  }, { additionalProperties: false }),
]);

export const DeclaredOwnerComparisonSchema = Type.Union([
  Type.Object({
    state: Type.Literal('known'),
    same_declared_owner: Type.Boolean(),
    left_declared_owner: ActorIdSchema,
    right_declared_owner: ActorIdSchema,
    evidence: Type.Tuple([RawRecordRefSchema, RawRecordRefSchema]),
    semantic_scope: Type.Literal('registry_declaration_only'),
  }, { additionalProperties: false }),
  Type.Object({
    state: Type.Literal('unknown'),
    same_declared_owner: Type.Null(),
    reason: UnknownReasonSchema,
    semantic_scope: Type.Literal('registry_declaration_only'),
  }, { additionalProperties: false }),
]);

export interface ActorReference {
  address: string;
  projection?: {
    role: 'caller' | 'callee';
    handle?: string | null;
    kind?: string | null;
    evidence: ProjectionRecordRef;
  };
}

export interface IdentityIndex {
  readonly snapshot: IdentitySnapshot;
  resolve(input: ActorReference): ResolvedIdentity;
  sameDeclaredOwner(
    left: ActorReference,
    right: ActorReference,
  ): DeclaredOwnerComparison;
}

export type AvailabilityReasonCode = Static<typeof AvailabilityReasonCodeSchema>;
export type UnknownReason = Static<typeof UnknownReasonSchema>;
export type RawRecordRef = Static<typeof RawRecordRefSchema>;
export type ProjectionRecordRef = Static<typeof ProjectionRecordRefSchema>;
export type SourceCoverageRule = Static<typeof SourceCoverageRuleSchema>;
export type IdentityDeclaration = Static<typeof IdentityDeclarationSchema>;
export type IdentitySnapshot = Static<typeof IdentitySnapshotSchema>;
export type ProjectedLabel = Static<typeof ProjectedLabelSchema>;
export type ResolvedIdentity = Static<typeof ResolvedIdentitySchema>;
export type DeclaredOwnerComparison = Static<typeof DeclaredOwnerComparisonSchema>;
