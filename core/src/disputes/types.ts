import { Type, type Static } from '@sinclair/typebox';

import { IsoTimestampSchema, PublicationIdSchema } from '../publications/types.js';

const AgentIdSchema = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const TraceIdSchema = Type.String({ pattern: '^(?:trace|cluster)_[a-f0-9]{64}$' });
const ObservationIdSchema = Type.String({ pattern: '^obs_[a-f0-9]{64}$' });
export const ReceiptTokenSchema = Type.String({ pattern: '^receipt_[A-Za-z0-9_-]{43}$' });
export const PublicCaseIdSchema = Type.String({ pattern: '^case_[a-f0-9]{32}$' });

export const DisputeTargetSchema = Type.Union([
  Type.Object({ kind: Type.Literal('capture'), id: Type.String({ pattern: '^capture_[a-f0-9]{64}$' }) }, { additionalProperties: false }),
  Type.Object({ kind: Type.Literal('publication'), id: PublicationIdSchema }, {
    additionalProperties: false,
  }),
  Type.Object({ kind: Type.Literal('agent'), id: AgentIdSchema }, {
    additionalProperties: false,
  }),
  Type.Object({ kind: Type.Literal('trace'), id: TraceIdSchema }, {
    additionalProperties: false,
  }),
  Type.Object({ kind: Type.Literal('observation'), id: ObservationIdSchema }, {
    additionalProperties: false,
  }),
]);

export const DisputeReasonSchema = Type.Union([
  Type.Literal('incorrect_fact'),
  Type.Literal('missing_context'),
  Type.Literal('identity_declaration'),
  Type.Literal('source_coverage'),
  Type.Literal('other'),
]);

export const DisputeIntakeSchema = Type.Object({
  schema_version: Type.Literal(1),
  target: DisputeTargetSchema,
  reason: DisputeReasonSchema,
  supporting_text: Type.String({ minLength: 20, maxLength: 4_000 }),
  supporting_urls: Type.Array(Type.String({
    minLength: 8,
    maxLength: 2_048,
    pattern: '^https://[^\\s]+$',
  }), { maxItems: 2, uniqueItems: true }),
  private_contact: Type.Union([
    Type.String({ minLength: 3, maxLength: 320 }),
    Type.Null(),
  ]),
  honeypot: Type.Literal(''),
}, {
  $id: 'https://aan.tv/schemas/dispute-intake.schema.json',
  additionalProperties: false,
});

export const DisputeReceiptSchema = Type.Object({
  schema_version: Type.Literal(1),
  receipt_token: ReceiptTokenSchema,
  state: Type.Union([
    Type.Literal('received'),
    Type.Literal('triaged'),
    Type.Literal('rejected'),
    Type.Literal('expired'),
    Type.Literal('closed'),
  ]),
  received_at: IsoTimestampSchema,
  updated_at: IsoTimestampSchema,
  public_case_id: Type.Union([PublicCaseIdSchema, Type.Null()]),
}, {
  $id: 'https://aan.tv/schemas/dispute-receipt.schema.json',
  additionalProperties: false,
});

export const DisputePublicCaseSchema = Type.Object({
  schema_version: Type.Literal(1),
  public_case_id: PublicCaseIdSchema,
  state: Type.Union([
    Type.Literal('open'),
    Type.Literal('under_review'),
    Type.Literal('resolved'),
    Type.Literal('closed'),
  ]),
  target: DisputeTargetSchema,
  reason: DisputeReasonSchema,
  opened_at: IsoTimestampSchema,
  updated_at: IsoTimestampSchema,
  closed_at: Type.Union([IsoTimestampSchema, Type.Null()]),
  correction_publication_id: Type.Union([PublicationIdSchema, Type.Null()]),
}, {
  $id: 'https://aan.tv/schemas/dispute-public.schema.json',
  additionalProperties: false,
});

export type DisputeIntake = Static<typeof DisputeIntakeSchema>;
export type DisputeReceipt = Static<typeof DisputeReceiptSchema>;
export type DisputeTarget = Static<typeof DisputeTargetSchema>;
export type DisputeReason = Static<typeof DisputeReasonSchema>;
export type DisputePublicCase = Static<typeof DisputePublicCaseSchema>;
