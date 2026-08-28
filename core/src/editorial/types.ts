import { Type, type Static } from '@sinclair/typebox';

import {
  IsoTimestampSchema,
  PortablePathSchema,
  PublicationIdSchema,
  Sha256Schema,
} from '../publications/types.js';

const EvidenceLabelSchema = Type.String({ pattern: '^[a-z][a-z0-9-]{0,31}$' });

function evidenceRef<const T extends string>(kind: T, idPattern: string) {
  return Type.Object({
    label: EvidenceLabelSchema,
    kind: Type.Literal(kind),
    id: Type.String({ pattern: idPattern }),
    publication_id: PublicationIdSchema,
  }, { additionalProperties: false });
}

export const EditorialEvidenceRefSchema = Type.Union([
  evidenceRef('agent', '^0x[a-f0-9]{64}$'),
  evidenceRef('observation', '^obs_[a-f0-9]{64}$'),
  evidenceRef('trace', '^trace_[a-f0-9]{64}$'),
  evidenceRef('context_cluster', '^cluster_[a-f0-9]{64}$'),
  evidenceRef('signal', '^signal_[a-f0-9]{64}$'),
  evidenceRef('explanation', '^explanation_[a-f0-9]{64}$'),
]);

export const EditorialApprovalSchema = Type.Object({
  approved_by: Type.String({ minLength: 1, maxLength: 80, pattern: '^[a-zA-Z0-9._-]+$' }),
  approved_at: IsoTimestampSchema,
  content_sha256: Sha256Schema,
}, { additionalProperties: false });

export const EditionContentSchema = Type.Object({
  schema_version: Type.Literal(1),
  slug: Type.String({ pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 80 }),
  title: Type.String({ minLength: 1, maxLength: 160 }),
  summary: Type.String({ minLength: 20, maxLength: 500 }),
  evidence_publication_id: PublicationIdSchema,
  authors: Type.Array(Type.String({
    minLength: 1,
    maxLength: 80,
    pattern: '^[a-zA-Z0-9._-]+$',
  }), { minItems: 1, uniqueItems: true }),
  evidence_refs: Type.Array(EditorialEvidenceRefSchema, { minItems: 1 }),
  summary_refs: Type.Array(EvidenceLabelSchema, { minItems: 1, uniqueItems: true }),
  body_markdown: Type.String({ minLength: 1, maxLength: 40_000 }),
}, { additionalProperties: false });

export const EditionSourceSchema = Type.Object({
  ...EditionContentSchema.properties,
  input_kind: Type.Literal('edition'),
  source_path: PortablePathSchema,
  source_sha256: Sha256Schema,
  source_text: Type.String({ minLength: 1, maxLength: 64_000 }),
  approval: EditorialApprovalSchema,
}, { additionalProperties: false });

export const CorrectionContentSchema = Type.Object({
  schema_version: Type.Literal(1),
  input_kind: Type.Literal('correction'),
  target_publication_id: PublicationIdSchema,
  reason: Type.Union([
    Type.Literal('data_error'),
    Type.Literal('method_error'),
    Type.Literal('editorial_error'),
    Type.Literal('source_revision'),
    Type.Literal('other'),
  ]),
  summary: Type.String({ minLength: 20, maxLength: 1_000 }),
  evidence_refs: Type.Array(EditorialEvidenceRefSchema, { minItems: 1 }),
  dispute_case_id: Type.Union([
    Type.String({ pattern: '^case_[a-f0-9]{32}$' }),
    Type.Null(),
  ]),
}, { additionalProperties: false });

export const CorrectionSourceSchema = Type.Object({
  ...CorrectionContentSchema.properties,
  source_path: PortablePathSchema,
  source_sha256: Sha256Schema,
  source_text: Type.String({ minLength: 1, maxLength: 64_000 }),
  approval: EditorialApprovalSchema,
}, { additionalProperties: false });

export const EditorialInputSchema = Type.Union([
  EditionSourceSchema,
  CorrectionSourceSchema,
]);

export const EditorialInputCollectionSchema = Type.Array(EditorialInputSchema, {
  maxItems: 100,
});

export const EditionArtifactSchema = Type.Object({
  ...EditionSourceSchema.properties,
  edition_id: Type.String({ pattern: '^edition_[a-f0-9]{64}$' }),
}, {
  $id: 'https://aan.tv/schemas/edition.schema.json',
  additionalProperties: false,
});

export const CorrectionArtifactSchema = Type.Object({
  ...CorrectionSourceSchema.properties,
  correction_id: Type.String({ pattern: '^correction_[a-f0-9]{64}$' }),
}, {
  $id: 'https://aan.tv/schemas/correction.schema.json',
  additionalProperties: false,
});

export const EditionArtifactCollectionSchema = Type.Object({
  schema_version: Type.Literal(1),
  editorial_version: Type.Literal('editorial-v1'),
  editions: Type.Array(EditionArtifactSchema),
}, { additionalProperties: false });

export const CorrectionArtifactCollectionSchema = Type.Object({
  schema_version: Type.Literal(1),
  editorial_version: Type.Literal('editorial-v1'),
  corrections: Type.Array(CorrectionArtifactSchema),
}, { additionalProperties: false });

export type EditorialEvidenceRef = Static<typeof EditorialEvidenceRefSchema>;
export type EditorialApproval = Static<typeof EditorialApprovalSchema>;
export type EditionContent = Static<typeof EditionContentSchema>;
export type EditionSource = Static<typeof EditionSourceSchema>;
export type CorrectionContent = Static<typeof CorrectionContentSchema>;
export type CorrectionSource = Static<typeof CorrectionSourceSchema>;
export type EditorialInput = Static<typeof EditorialInputSchema>;
export type EditionArtifact = Static<typeof EditionArtifactSchema>;
export type CorrectionArtifact = Static<typeof CorrectionArtifactSchema>;
export type EditionArtifactCollection = Static<typeof EditionArtifactCollectionSchema>;
export type CorrectionArtifactCollection = Static<typeof CorrectionArtifactCollectionSchema>;
