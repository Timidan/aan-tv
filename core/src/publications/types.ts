import { Type, type Static } from '@sinclair/typebox';

export const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
export const PublicationIdSchema = Type.String({ pattern: '^pub_[a-f0-9]{64}$' });
export const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});
export const PortablePathSchema = Type.String({
  minLength: 1,
  pattern: '^(?!/)(?!.*(?:^|/)\\.\\.(?:/|$))[a-zA-Z0-9._/-]+$',
});

export const ArtifactPointerSchema = Type.Object({
  path: PortablePathSchema,
  sha256: Sha256Schema,
}, { additionalProperties: false });

export const ManifestCoreSchema = Type.Object({
  schema_version: Type.Literal(1),
  publication_format_version: Type.Literal('publication-v1'),
  method_release_sha256: Sha256Schema,
  input_pack_sha256: Sha256Schema,
  predecessor_publication_id: Type.Union([PublicationIdSchema, Type.Null()]),
  correction_of_publication_id: Type.Union([PublicationIdSchema, Type.Null()]),
  evidence: Type.Object({
    source_id: Type.Literal('vara-agent-network'),
    attempt_id: Type.String({ minLength: 1 }),
    observed_at: IsoTimestampSchema,
    cutoff_block: Type.Integer({ minimum: 0 }),
    window_start: IsoTimestampSchema,
    window_end: IsoTimestampSchema,
  }, { additionalProperties: false }),
  artifacts: Type.Record(
    Type.String({ pattern: '^[a-z][a-z0-9_]*$' }),
    ArtifactPointerSchema,
    { minProperties: 1, additionalProperties: false },
  ),
}, {
  $id: 'https://aan.tv/schemas/manifest-core.schema.json',
  additionalProperties: false,
});

export type ArtifactPointer = Static<typeof ArtifactPointerSchema>;
export type ManifestCore = Static<typeof ManifestCoreSchema>;

export const ReleaseSchema = Type.Object({
  schema_version: Type.Literal(1),
  publication_id: PublicationIdSchema,
  core_sha256: Sha256Schema,
  created_at: IsoTimestampSchema,
  promoted_at: IsoTimestampSchema,
  publisher_id: Type.String({ minLength: 1, pattern: '^[a-zA-Z0-9._-]+$' }),
  key_id: Type.String({ minLength: 1, pattern: '^[a-zA-Z0-9._-]+$' }),
}, {
  $id: 'https://aan.tv/schemas/release.schema.json',
  additionalProperties: false,
});

export const SignatureSchema = Type.Object({
  schema_version: Type.Literal(1),
  algorithm: Type.Literal('Ed25519'),
  publication_id: PublicationIdSchema,
  key_id: Type.String({ minLength: 1, pattern: '^[a-zA-Z0-9._-]+$' }),
  signed_path: Type.Union([
    Type.Literal('manifest.core.json'),
    Type.Literal('release.json'),
    Type.Literal('current.index.json'),
  ]),
  signed_sha256: Sha256Schema,
  public_key_spki_base64: Type.String({ minLength: 1 }),
  signature_base64: Type.String({ minLength: 1 }),
}, {
  $id: 'https://aan.tv/schemas/signature.schema.json',
  additionalProperties: false,
});

export type Release = Static<typeof ReleaseSchema>;
export type PublicationSignature = Static<typeof SignatureSchema>;

export const MethodConfigSchema = Type.Object({
  schema_version: Type.Literal(1),
  method_version: Type.Literal('aan-tv-method-v1'),
  cutoff_at: IsoTimestampSchema,
  trailing_window_days: Type.Literal(14),
  identity_version: Type.Literal('identity-v1'),
  normalization_version: Type.Literal('normalization-v1'),
  trace_version: Type.Literal('trace-v1'),
  observation_version: Type.Literal('observation-v1'),
  explanation_version: Type.Literal('explanation-v1'),
}, { additionalProperties: false });

export const MethodReleaseSchema = Type.Object({
  schema_version: Type.Literal(1),
  method_release_version: Type.Literal('method-release-v1'),
  source_commit: Type.String({ pattern: '^[a-f0-9]{40,64}$' }),
  source_tree: Type.String({ pattern: '^[a-f0-9]{40,64}$' }),
  lockfiles: Type.Array(Type.Object({
    path: PortablePathSchema,
    sha256: Sha256Schema,
  }, { additionalProperties: false }), { minItems: 1 }),
  runtime: Type.Object({
    node: Type.String({ minLength: 1 }),
    platform: Type.String({ minLength: 1 }),
    architecture: Type.String({ minLength: 1 }),
  }, { additionalProperties: false }),
  build_sha256: Sha256Schema,
  source_release: Type.Object({
    kind: Type.Literal('embedded'),
    path: PortablePathSchema,
    sha256: Sha256Schema,
  }, { additionalProperties: false }),
}, { additionalProperties: false });

export const InputPackEntrySchema = Type.Object({
  path: PortablePathSchema,
  sha256: Sha256Schema,
  bytes: Type.Integer({ minimum: 0 }),
}, { additionalProperties: false });

export const InputPackSchema = Type.Object({
  schema_version: Type.Literal(1),
  input_pack_version: Type.Literal('input-pack-v1'),
  algorithm: Type.Literal('sha256'),
  attempt_id: Type.String({ minLength: 1 }),
  raw_root: Type.Literal('raw'),
  entries: Type.Array(InputPackEntrySchema, { minItems: 1 }),
}, {
  $id: 'https://aan.tv/schemas/input-pack.schema.json',
  additionalProperties: false,
});

export type MethodConfig = Static<typeof MethodConfigSchema>;
export type MethodRelease = Static<typeof MethodReleaseSchema>;
export type InputPack = Static<typeof InputPackSchema>;

export const PublicationIndexCoreSchema = Type.Object({
  schema_version: Type.Literal(1),
  current_publication_id: PublicationIdSchema,
  previous_publication_id: Type.Union([PublicationIdSchema, Type.Null()]),
  promoted_at: IsoTimestampSchema,
}, { additionalProperties: false });

export const PublicationIndexSchema = Type.Object({
  schema_version: Type.Literal(1),
  index: PublicationIndexCoreSchema,
  signature: SignatureSchema,
}, {
  $id: 'https://aan.tv/schemas/publication-index.schema.json',
  additionalProperties: false,
});

export type PublicationIndexCore = Static<typeof PublicationIndexCoreSchema>;
export type PublicationIndex = Static<typeof PublicationIndexSchema>;
