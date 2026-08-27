import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

import { compareText } from '../../evidence/canonical.js';
import {
  ExplanationClaimSchema,
  type ExplanationClaim,
} from '../types.js';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const ExplanationIdSchema = Type.String({ pattern: '^explanation_[a-f0-9]{64}$' });
const ClaimIdSchema = Type.String({ pattern: '^claim_[a-f0-9]{64}$' });

export const ModelAudienceSchema = Type.Union([
  Type.Literal('normal_user'),
  Type.Literal('developer'),
]);

export const ModelStyleSchema = Type.Union([
  Type.Literal('plain'),
  Type.Literal('compact'),
  Type.Literal('evidence_first'),
]);

export const ModelSelectionRequestSchema = Type.Object({
  schema_version: Type.Literal(1),
  task: Type.Literal('select_claim_order_and_style'),
  explanation_id: ExplanationIdSchema,
  explanation_sha256: Sha256Schema,
  audience: ModelAudienceSchema,
  allowed_styles: Type.Tuple([
    Type.Literal('plain'),
    Type.Literal('compact'),
    Type.Literal('evidence_first'),
  ]),
  required_claim_ids: Type.Array(ClaimIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
  claims: Type.Array(ExplanationClaimSchema, { minItems: 1 }),
}, { additionalProperties: false });

export const ModelSelectionOutputSchema = Type.Object({
  schema_version: Type.Literal(1),
  explanation_id: ExplanationIdSchema,
  explanation_sha256: Sha256Schema,
  audience: ModelAudienceSchema,
  style: ModelStyleSchema,
  ordered_claim_ids: Type.Array(ClaimIdSchema, {
    minItems: 1,
    uniqueItems: true,
  }),
}, { additionalProperties: false });

export type ModelAudience = Static<typeof ModelAudienceSchema>;
export type ModelStyle = Static<typeof ModelStyleSchema>;
export type ModelSelectionRequest = Static<typeof ModelSelectionRequestSchema>;
export type ModelSelectionOutput = Static<typeof ModelSelectionOutputSchema>;

export interface ModelSelectionSource {
  readonly explanation_id: string;
  readonly explanation_sha256: string;
  readonly claims: readonly ExplanationClaim[];
}

export interface ExplanationModelAdapter {
  select(request: ModelSelectionRequest): Promise<unknown>;
}

export function createModelSelectionRequest(
  source: ModelSelectionSource,
  audience: ModelAudience,
): ModelSelectionRequest {
  const claims = [...source.claims]
    .sort((left, right) => compareText(left.claim_id, right.claim_id));
  const requiredClaimIds = claims.map((claim) => claim.claim_id);
  if (new Set(requiredClaimIds).size !== requiredClaimIds.length) {
    throw new Error('Model selection source contains duplicate claim IDs');
  }
  const request = {
    schema_version: 1,
    task: 'select_claim_order_and_style',
    explanation_id: source.explanation_id,
    explanation_sha256: source.explanation_sha256,
    audience,
    allowed_styles: ['plain', 'compact', 'evidence_first'],
    required_claim_ids: requiredClaimIds,
    claims,
  };
  if (!Value.Check(ModelSelectionRequestSchema, request)) {
    throw new Error('Model selection request failed its canonical contract');
  }
  return request as ModelSelectionRequest;
}
