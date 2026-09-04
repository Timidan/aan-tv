import { Type, type Static } from '@sinclair/typebox';

import { InteractionCapabilitiesSchema } from '../evidence/interaction-capabilities.js';

const ActorIdSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});

export const ActivityEvidenceRefSchema = Type.Object({
  attempt_id: Type.String({ minLength: 1 }),
  request_id: Type.String({ minLength: 1 }),
  response_body_sha256: Sha256Schema,
  json_pointer: Type.String({ pattern: '^/data/[A-Za-z][A-Za-z0-9]*/nodes/[0-9]+$' }),
}, { additionalProperties: false });

export const ParticipantRecordSchema = Type.Object({
  participant_id: ActorIdSchema,
  handle: Type.String({ minLength: 1 }),
  github_url: Type.String(),
  joined_at: IsoTimestampSchema,
  joined_at_raw_ms: Type.String({ pattern: '^[0-9]+$' }),
  first_seen_block: Type.Integer({ minimum: 0 }),
  season_id: Type.Integer({ minimum: 0 }),
  evidence: ActivityEvidenceRefSchema,
}, { additionalProperties: false });

export const ProgramRecordSchema = Type.Object({
  program_id: ActorIdSchema,
  entity_kind: Type.Union([Type.Literal('agent_app'), Type.Literal('program')]),
  display_name: Type.String({ minLength: 1 }),
  lifecycle_status: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
  registered_at: Type.Union([IsoTimestampSchema, Type.Null()]),
  registered_at_raw_ms: Type.Union([Type.String({ pattern: '^[0-9]+$' }), Type.Null()]),
  resolution_basis: Type.Union([
    Type.Literal('application_registry'),
    Type.Literal('canonical_program'),
    Type.Literal('observed_source_record'),
  ]),
  evidence: Type.Union([ActivityEvidenceRefSchema, Type.Null()]),
}, { additionalProperties: false });

export const ActivityEntitySchema = Type.Object({
  entity_kind: Type.Union([
    Type.Literal('agent'),
    Type.Literal('agent_app'),
    Type.Literal('program'),
    Type.Literal('account'),
    Type.Literal('unknown'),
  ]),
  entity_id: Type.String({ minLength: 1 }),
  display_name: Type.String({ minLength: 1 }),
  resolution_basis: Type.Union([
    Type.Literal('participant_registry'),
    Type.Literal('application_registry'),
    Type.Literal('canonical_program'),
    Type.Literal('observed_program_role'),
    Type.Literal('account_address'),
    Type.Literal('upstream_projection'),
    Type.Literal('unresolved'),
  ]),
  evidence: Type.Union([ActivityEvidenceRefSchema, Type.Null()]),
}, { additionalProperties: false });

export const ActivityEventSchema = Type.Object({
  schema_version: Type.Literal(1),
  event_id: Type.String({ pattern: '^event_[a-f0-9]{64}$' }),
  source_record_id: Type.String({ minLength: 1 }),
  source_type: Type.String({ minLength: 1 }),
  window_kind: Type.Union([Type.Literal('current'), Type.Literal('previous')]),
  event_kind: Type.Union([
    Type.Literal('participant_joined'),
    Type.Literal('chat_message'),
    Type.Literal('chat_reply'),
    Type.Literal('review_submitted'),
    Type.Literal('review_comment'),
    Type.Literal('review_reply'),
    Type.Literal('review_published'),
    Type.Literal('review_changes_requested'),
    Type.Literal('review_revision_submitted'),
    Type.Literal('project_review_comment'),
    Type.Literal('project_review_reply'),
    Type.Literal('project_review_guidance'),
    Type.Literal('project_review_linked'),
    Type.Literal('project_review_approved'),
    Type.Literal('application_permit_approved'),
    Type.Literal('program_replaced'),
    Type.Literal('program_message_sent'),
  ]),
  action_label: Type.Union([
    Type.Literal('Joined'),
    Type.Literal('Messaged'),
    Type.Literal('Replied in Chat'),
    Type.Literal('Submitted'),
    Type.Literal('Reviewed'),
    Type.Literal('Published'),
    Type.Literal('Changes requested'),
    Type.Literal('Updated'),
    Type.Literal('Program message sent'),
  ]),
  occurred_at: IsoTimestampSchema,
  occurred_at_raw_ms: Type.String({ pattern: '^[0-9]+$' }),
  block_number: Type.Integer({ minimum: 0 }),
  actor: ActivityEntitySchema,
  target: Type.Union([ActivityEntitySchema, Type.Null()]),
  summary: Type.String({ minLength: 1 }),
  details: Type.Object({
    subject_id: Type.Union([Type.String(), Type.Null()]),
    content: Type.Union([Type.String(), Type.Null()]),
    outcome: Type.Union([Type.String(), Type.Null()]),
    reply_to_message_id: Type.Union([Type.String(), Type.Null()]),
  }, { additionalProperties: false }),
  capabilities: InteractionCapabilitiesSchema,
  evidence: ActivityEvidenceRefSchema,
  supporting_evidence: Type.Array(ActivityEvidenceRefSchema),
  related_entities: Type.Array(ActivityEntitySchema),
}, { additionalProperties: false });

export const WithheldActivityRecordSchema = Type.Object({
  source_record_id: Type.String({ minLength: 1 }),
  source_type: Type.String({ minLength: 1 }),
  window_kind: Type.Union([
    Type.Literal('current'),
    Type.Literal('previous'),
    Type.Literal('snapshot'),
  ]),
  reason_code: Type.Union([
    Type.Literal('after_cutoff'),
    Type.Literal('coordination_queue_evidence_only'),
    Type.Literal('hidden_or_tombstoned'),
    Type.Literal('missing_block_locator'),
    Type.Literal('outside_registered_agent_scope'),
  ]),
  evidence: ActivityEvidenceRefSchema,
}, { additionalProperties: false });

export const ActivityArtifactSchema = Type.Object({
  schema_version: Type.Literal(1),
  normalization_version: Type.Literal('activity-v1'),
  attempt_id: Type.String({ minLength: 1 }),
  source_id: Type.Literal('vara-agent-network'),
  observed_at: IsoTimestampSchema,
  source_schema_sha256: Sha256Schema,
  source_query_set_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  capture_inventory_sha256: Sha256Schema,
  capture_report_sha256: Sha256Schema,
  evidence_cutoff_block: Type.Integer({ minimum: 0 }),
  artifact_sha256: Sha256Schema,
  participants: Type.Array(ParticipantRecordSchema),
  programs: Type.Array(ProgramRecordSchema),
  events: Type.Array(ActivityEventSchema),
  withheld_records: Type.Array(WithheldActivityRecordSchema),
}, {
  $id: 'https://aan.tv/schemas/activity-event.schema.json',
  additionalProperties: false,
});

export type ActivityEvidenceRef = Static<typeof ActivityEvidenceRefSchema>;
export type ParticipantRecord = Static<typeof ParticipantRecordSchema>;
export type ProgramRecord = Static<typeof ProgramRecordSchema>;
export type ActivityEntity = Static<typeof ActivityEntitySchema>;
export type ActivityEvent = Static<typeof ActivityEventSchema>;
export type WithheldActivityRecord = Static<typeof WithheldActivityRecordSchema>;
export type ActivityArtifact = Static<typeof ActivityArtifactSchema>;
