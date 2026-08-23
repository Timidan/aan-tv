import { Type, type Static } from '@sinclair/typebox';

const IsoTimestamp = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{3})?Z$',
});
const Sha256 = Type.String({ pattern: '^[a-f0-9]{64}$' });
const BlockNumber = Type.Integer({ minimum: 0 });
const NullableBlockNumber = Type.Union([BlockNumber, Type.Null()]);
const ReasonCodes = Type.Array(Type.String({ minLength: 1 }), { uniqueItems: true });

export const CapabilityStateSchema = Type.Union([
  Type.Literal('available'),
  Type.Literal('unavailable'),
  Type.Literal('ambiguous'),
  Type.Literal('probe_failed'),
]);

export const SourceCapabilityContractSchema = Type.Object(
  {
    schema_version: Type.Literal(1),
    source_id: Type.String({ minLength: 1 }),
    observed_at: IsoTimestamp,
    schema_sha256: Sha256,
    query_set_sha256: Sha256,
    capabilities: Type.Array(
      Type.Object(
        {
          key: Type.String({ minLength: 1 }),
          state: CapabilityStateSchema,
          reason_code: Type.String({ minLength: 1 }),
          evidence_refs: Type.Array(Type.String({ minLength: 1 }), { minItems: 1, uniqueItems: true }),
        },
        { additionalProperties: false },
      ),
      { minItems: 1 },
    ),
  },
  { $id: 'https://aan.tv/schemas/source-capabilities.schema.json', additionalProperties: false },
);

export const CaptureAttemptSchema = Type.Object(
  {
    schema_version: Type.Literal(1),
    attempt_id: Type.String({ minLength: 1 }),
    source_id: Type.String({ minLength: 1 }),
    started_at: IsoTimestamp,
    completed_at: Type.Union([IsoTimestamp, Type.Null()]),
    disposition: Type.Union([
      Type.Literal('running'),
      Type.Literal('captured'),
      Type.Literal('withheld'),
      Type.Literal('failed'),
    ]),
    evidence_cutoff_block: NullableBlockNumber,
    capability_contract_sha256: Type.Union([Sha256, Type.Null()]),
    raw_root: Type.String({ minLength: 1 }),
    reason_codes: ReasonCodes,
  },
  { $id: 'https://aan.tv/schemas/capture-attempt.schema.json', additionalProperties: false },
);

export const OperationalStatusSchema = Type.Object(
  {
    schema_version: Type.Literal(1),
    observed_at: IsoTimestamp,
    attempt_id: Type.String({ minLength: 1 }),
    state: Type.Union([
      Type.Literal('healthy'),
      Type.Literal('quiet'),
      Type.Literal('degraded'),
      Type.Literal('unavailable'),
    ]),
    reason_codes: ReasonCodes,
    indexer_head: NullableBlockNumber,
    finalized_head: NullableBlockNumber,
    current_publication_id: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
    publication_evidence_cutoff_block: NullableBlockNumber,
  },
  { $id: 'https://aan.tv/schemas/operational-status.schema.json', additionalProperties: false },
);

export type CaptureAttempt = Static<typeof CaptureAttemptSchema>;
export type OperationalStatus = Static<typeof OperationalStatusSchema>;
export type SourceCapabilityContract = Static<typeof SourceCapabilityContractSchema>;
