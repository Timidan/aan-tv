import { Type, type Static, type TSchema } from '@sinclair/typebox';

import {
  ActivityEventSchema,
  ParticipantRecordSchema,
  ProgramRecordSchema,
} from '../activity/index.js';
import { OperationalStatusSchema, SourceCapabilityContractSchema } from '../contracts/index.js';
import { NormalizedObservationSchema } from '../evidence/normalize.js';
import { ExplanationSchema } from '../explanations/types.js';
import {
  NetworkSnapshotAgentSchema,
  NetworkSnapshotArtifactSchema,
  ObservationWindowsSchema,
  SignalRecordSchema,
} from '../observations/types.js';
import {
  InputPackSchema,
  ManifestCoreSchema,
  MethodConfigSchema,
  MethodReleaseSchema,
  PublicationIdSchema,
  PublicationIndexSchema,
  ReleaseSchema,
  SignatureSchema,
} from '../publications/types.js';
import { TraceSchema } from '../traces/types.js';
import {
  CorrectionArtifactSchema,
  EditionArtifactSchema,
  EditorialApprovalSchema,
  EditorialEvidenceRefSchema,
} from '../editorial/types.js';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});

function stripNestedIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNestedIds);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== '$id')
        .map(([key, entry]) => [key, stripNestedIds(entry)]),
    );
  }
  return value;
}

function embeddedSchema<T extends TSchema>(schema: T): T {
  return stripNestedIds(schema) as T;
}

function apiSchemaId(name: string): string {
  return 'https://aan.tv/schemas/api-' + name + '.schema.json';
}

export const ProblemSchema = Type.Object({
  type: Type.String({ pattern: '^https://aan\\.tv/problems/[a-z0-9-]+$' }),
  title: Type.String({ minLength: 1 }),
  status: Type.Integer({ minimum: 400, maximum: 599 }),
  detail: Type.String({ minLength: 1 }),
  instance: Type.String({ minLength: 1 }),
}, {
  $id: apiSchemaId('problem'),
  additionalProperties: false,
});

export const EvidenceMetadataSchema = Type.Object({
  clock: Type.Literal('publication'),
  source_id: Type.Literal('vara-agent-network'),
  attempt_id: Type.String({ minLength: 1 }),
  observed_at: IsoTimestampSchema,
  cutoff_block: Type.Integer({ minimum: 0 }),
  windows: ObservationWindowsSchema,
}, { additionalProperties: false });

export const SourceSummarySchema = Type.Object({
  capture_state: Type.Literal('accepted'),
  capability_contract_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
}, { additionalProperties: false });

export const ProvenanceSchema = Type.Object({
  manifest_url: Type.String({ minLength: 1 }),
  artifacts: Type.Array(Type.Object({
    name: Type.Union([
      Type.Literal('normalization'),
      Type.Literal('activity'),
      Type.Literal('traces'),
      Type.Literal('observations'),
      Type.Literal('explanations'),
      Type.Literal('editions'),
      Type.Literal('corrections'),
    ]),
    sha256: Sha256Schema,
  }, { additionalProperties: false }), { uniqueItems: true }),
  input_pack_sha256: Sha256Schema,
  method_release_sha256: Sha256Schema,
}, { additionalProperties: false });

export function evidenceEnvelopeSchema<T extends TSchema>(data: T, id?: string) {
  return Type.Object({
    schema_version: Type.Literal(1),
    publication_id: PublicationIdSchema,
    evidence: EvidenceMetadataSchema,
    source: SourceSummarySchema,
    provenance: ProvenanceSchema,
    data,
  }, { additionalProperties: false, ...(id ? { $id: id } : {}) });
}

export function pageSchema<T extends TSchema>(item: T) {
  return Type.Object({
    items: Type.Array(item),
    next_cursor: Type.Union([Type.String({ minLength: 1 }), Type.Null()]),
  }, { additionalProperties: false });
}

export const StatusResponseSchema = Type.Object({
  ...OperationalStatusSchema.properties,
  clock: Type.Literal('live_monitor'),
}, {
  $id: 'https://aan.tv/schemas/api-status-response.schema.json',
  additionalProperties: false,
});

export const CurrentPublicationResponseSchema = Type.Object({
  schema_version: Type.Literal(1),
  current_publication_id: PublicationIdSchema,
  previous_publication_id: Type.Union([PublicationIdSchema, Type.Null()]),
  promoted_at: IsoTimestampSchema,
  signature_verified: Type.Literal(true),
  index: embeddedSchema(PublicationIndexSchema),
}, {
  $id: 'https://aan.tv/schemas/api-current-publication-response.schema.json',
  additionalProperties: false,
});

export const WellKnownResponseSchema = Type.Object({
  schema_version: Type.Literal(1),
  name: Type.Literal('AAN-TV'),
  product: Type.Literal('Vara agent observatory and interaction explainer'),
  official_vara_product: Type.Literal(false),
  api_version: Type.Literal('v1'),
  api_base: Type.Literal('/v1'),
  openapi_url: Type.Literal('/v1/openapi.json'),
  current_publication_url: Type.Literal('/v1/publications/current'),
  status_url: Type.Literal('/v1/status'),
}, {
  $id: 'https://aan.tv/schemas/api-well-known-response.schema.json',
  additionalProperties: false,
});

const EmbeddedNetworkSnapshotSchema = embeddedSchema(NetworkSnapshotArtifactSchema);
const EmbeddedNetworkAgentSchema = embeddedSchema(NetworkSnapshotAgentSchema);

export const NetworkResponseSchema = evidenceEnvelopeSchema(Type.Object({
  registered_program_count: Type.Integer({ minimum: 0 }),
  registered_participant_count: Type.Integer({ minimum: 0 }),
  historical_context: EmbeddedNetworkSnapshotSchema.properties.historical_context,
  capability_contract_sha256:
    EmbeddedNetworkSnapshotSchema.properties.capability_contract_sha256,
  coverage_contract_sha256: EmbeddedNetworkSnapshotSchema.properties.coverage_contract_sha256,
  identity_input_sha256: EmbeddedNetworkSnapshotSchema.properties.identity_input_sha256,
  method_config_sha256: EmbeddedNetworkSnapshotSchema.properties.method_config_sha256,
  normalization_input_sha256:
    EmbeddedNetworkSnapshotSchema.properties.normalization_input_sha256,
  observation_input_sha256: EmbeddedNetworkSnapshotSchema.properties.observation_input_sha256,
  semantic_sha256: EmbeddedNetworkSnapshotSchema.properties.semantic_sha256,
  signals_semantic_sha256: EmbeddedNetworkSnapshotSchema.properties.signals_semantic_sha256,
}, { additionalProperties: false }), apiSchemaId('network-response'));
export const AgentsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(embeddedSchema(ParticipantRecordSchema)),
  apiSchemaId('agents-response'),
);
export const AgentResponseSchema = evidenceEnvelopeSchema(
  embeddedSchema(ParticipantRecordSchema),
  apiSchemaId('agent-response'),
);
export const ProgramSchema = Type.Object({
  ...embeddedSchema(ProgramRecordSchema).properties,
  identity_state: Type.Union([
    Type.Literal('agent_app'),
    Type.Literal('program'),
    Type.Literal('canonical_network_program'),
  ]),
  declared_owner: Type.Union([
    EmbeddedNetworkAgentSchema.properties.declared_owner,
    Type.Null(),
  ]),
  activity: Type.Union([
    Type.Object({
      current: EmbeddedNetworkAgentSchema.properties.current,
      previous: EmbeddedNetworkAgentSchema.properties.previous,
      latest_bounded_observation:
        EmbeddedNetworkAgentSchema.properties.latest_bounded_observation,
    }, { additionalProperties: false }),
    Type.Null(),
  ]),
}, { additionalProperties: false });
export const ProgramsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(ProgramSchema),
  apiSchemaId('programs-response'),
);
export const ProgramResponseSchema = evidenceEnvelopeSchema(
  ProgramSchema,
  apiSchemaId('program-response'),
);
export const EventsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(embeddedSchema(ActivityEventSchema)),
  apiSchemaId('events-response'),
);
export const EventResponseSchema = evidenceEnvelopeSchema(
  embeddedSchema(ActivityEventSchema),
  apiSchemaId('event-response'),
);
const SearchResultFields = {
  id: Type.String({ minLength: 1 }),
  label: Type.String({ minLength: 1 }),
  resource_path: Type.String({
    pattern: '^/v1/[a-z0-9_/-]+\\?publication=pub_[a-f0-9]{64}$',
  }),
};
export const SearchResultSchema = Type.Union([
  Type.Object({
    result_type: Type.Literal('agent'),
    match_basis: Type.Union([Type.Literal('exact_id'), Type.Literal('normalized_name')]),
    ...SearchResultFields,
  }, { additionalProperties: false }),
  Type.Object({
    result_type: Type.Literal('program'),
    match_basis: Type.Union([Type.Literal('exact_id'), Type.Literal('normalized_name')]),
    identity_state: ProgramSchema.properties.identity_state,
    ...SearchResultFields,
  }, { additionalProperties: false }),
  Type.Object({
    result_type: Type.Literal('event'),
    match_basis: Type.Union([
      Type.Literal('exact_id'),
      Type.Literal('source_record_id'),
      Type.Literal('block_number'),
    ]),
    event_kind: ActivityEventSchema.properties.event_kind,
    block_number: Type.Integer({ minimum: 0 }),
    ...SearchResultFields,
  }, { additionalProperties: false }),
  Type.Object({
    result_type: Type.Literal('trace'),
    match_basis: Type.Literal('exact_id'),
    trace_kind: Type.Union([Type.Literal('trace'), Type.Literal('cluster')]),
    ...SearchResultFields,
  }, { additionalProperties: false }),
  Type.Object({
    result_type: Type.Literal('interaction'),
    match_basis: Type.Union([
      Type.Literal('source_record_id'),
      Type.Literal('block_number'),
    ]),
    trace_id: Type.String({ pattern: '^(?:trace|cluster)_[a-f0-9]{64}$' }),
    block_number: Type.Integer({ minimum: 0 }),
    ...SearchResultFields,
  }, { additionalProperties: false }),
]);
export const SearchResponseSchema = evidenceEnvelopeSchema(Type.Object({
  query: Type.String({ minLength: 1, maxLength: 128 }),
  scope: Type.Literal('selected_publication'),
  items: Type.Array(SearchResultSchema, { maxItems: 25 }),
  truncated: Type.Boolean(),
}, { additionalProperties: false }), apiSchemaId('search-response'));
export const ObservationsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(embeddedSchema(NormalizedObservationSchema)),
  apiSchemaId('observations-response'),
);

export const TraceResponseSchema = evidenceEnvelopeSchema(Type.Object({
  trace: embeddedSchema(TraceSchema),
  explanation: Type.Union([embeddedSchema(ExplanationSchema), Type.Null()]),
}, { additionalProperties: false }), apiSchemaId('trace-response'));

export const CoverageResponseSchema = evidenceEnvelopeSchema(Type.Object({
  capabilities: embeddedSchema(SourceCapabilityContractSchema),
  coverage_contract_sha256: Sha256Schema,
  coverage_signals: Type.Array(embeddedSchema(SignalRecordSchema)),
}, { additionalProperties: false }), apiSchemaId('coverage-response'));

export const MethodResponseSchema = evidenceEnvelopeSchema(Type.Object({
  config: embeddedSchema(MethodConfigSchema),
  release: embeddedSchema(MethodReleaseSchema),
}, { additionalProperties: false }), apiSchemaId('method-response'));

export const EditionsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(embeddedSchema(EditionArtifactSchema)),
  apiSchemaId('editions-response'),
);

export const EditionResponseSchema = evidenceEnvelopeSchema(
  embeddedSchema(EditionArtifactSchema),
  apiSchemaId('edition-response'),
);

export const CorrectionsResponseSchema = evidenceEnvelopeSchema(
  pageSchema(embeddedSchema(CorrectionArtifactSchema)),
  apiSchemaId('corrections-response'),
);

export const PublicationResponseSchema = evidenceEnvelopeSchema(Type.Object({
  manifest: embeddedSchema(ManifestCoreSchema),
  release: embeddedSchema(ReleaseSchema),
  core_signature: embeddedSchema(SignatureSchema),
  release_signature: embeddedSchema(SignatureSchema),
  signature_verified: Type.Literal(true),
}, { additionalProperties: false }), apiSchemaId('publication-response'));

const DownloadEntrySchema = Type.Object({
  path: Type.String({ minLength: 1 }),
  sha256: Sha256Schema,
  bytes: Type.Integer({ minimum: 0 }),
  url: Type.String({ minLength: 1 }),
}, { additionalProperties: false });

export const InputPackResponseSchema = evidenceEnvelopeSchema(Type.Object({
  inventory: embeddedSchema(InputPackSchema),
  files: Type.Array(DownloadEntrySchema, { minItems: 1 }),
}, { additionalProperties: false }), apiSchemaId('input-pack-response'));

export const SchemaInventoryResponseSchema = evidenceEnvelopeSchema(Type.Object({
  schemas: Type.Array(Type.Object({
    name: Type.String({ minLength: 1 }),
    version: Type.Literal(1),
    source: Type.Union([Type.Literal('publication'), Type.Literal('runtime')]),
    sha256: Sha256Schema,
    bytes: Type.Integer({ minimum: 0 }),
    url: Type.String({ minLength: 1 }),
  }, { additionalProperties: false })),
}, { additionalProperties: false }), apiSchemaId('schema-inventory-response'));

export const TapeFeedResponseSchema = Type.Object({
  version: Type.Literal('https://jsonfeed.org/version/1.1'),
  title: Type.Literal('AAN-TV Tape'),
  home_page_url: Type.String({ pattern: '^https?://[^\\s]+/$' }),
  feed_url: Type.String({
    pattern: '^https?://[^\\s]+/feed/tape\\.json(?:\\?publication=pub_[a-f0-9]{64})?$',
  }),
  next_url: Type.Optional(Type.String({
    pattern: '^https?://[^\\s]+/feed/tape\\.json\\?publication=pub_[a-f0-9]{64}&limit=[1-9][0-9]*&cursor=[A-Za-z0-9_-]+$',
  })),
  _aan: Type.Object({
    schema_version: Type.Literal(1),
    publication_id: PublicationIdSchema,
    evidence_cutoff_block: Type.Integer({ minimum: 0 }),
    evidence_observed_at: IsoTimestampSchema,
  }, { additionalProperties: false }),
  items: Type.Array(Type.Object({
    id: Type.String({ pattern: '^obs_[a-f0-9]{64}$' }),
    date_published: IsoTimestampSchema,
    content_text: Type.String({ minLength: 1 }),
    _aan: Type.Object({
      observation_id: Type.String({ pattern: '^obs_[a-f0-9]{64}$' }),
      source_record_id: Type.String({ minLength: 1 }),
      observation_fact_sha256: Sha256Schema,
    }, { additionalProperties: false }),
  }, { additionalProperties: false })),
}, {
  $id: 'https://aan.tv/schemas/api-tape-feed-response.schema.json',
  additionalProperties: false,
});

export const EditionFeedResponseSchema = Type.Object({
  version: Type.Literal('https://jsonfeed.org/version/1.1'),
  title: Type.Literal('AAN-TV Editions'),
  home_page_url: Type.String({ pattern: '^https?://[^\\s]+/$' }),
  feed_url: Type.String({
    pattern: '^https?://[^\\s]+/feed/editions\\.json(?:\\?publication=pub_[a-f0-9]{64})?$',
  }),
  next_url: Type.Optional(Type.String({
    pattern: '^https?://[^\\s]+/feed/editions\\.json\\?publication=pub_[a-f0-9]{64}&limit=[1-9][0-9]*&cursor=[A-Za-z0-9_-]+$',
  })),
  _aan: Type.Object({
    schema_version: Type.Literal(1),
    publication_id: PublicationIdSchema,
    evidence_cutoff_block: Type.Integer({ minimum: 0 }),
    evidence_observed_at: IsoTimestampSchema,
  }, { additionalProperties: false }),
  items: Type.Array(Type.Object({
    id: Type.String({ pattern: '^edition_[a-f0-9]{64}$' }),
    url: Type.String({ pattern: '^https?://[^\\s]+/editions/[a-z0-9-]+\\?publication=pub_[a-f0-9]{64}$' }),
    title: Type.String({ minLength: 1 }),
    summary: Type.String({ minLength: 20 }),
    content_text: Type.String({ minLength: 1 }),
    date_published: IsoTimestampSchema,
    authors: Type.Array(Type.Object({
      name: Type.String({ minLength: 1 }),
    }, { additionalProperties: false }), { minItems: 1 }),
    _aan: Type.Object({
      evidence_publication_id: PublicationIdSchema,
      approval: embeddedSchema(EditorialApprovalSchema),
      evidence_refs: Type.Array(embeddedSchema(EditorialEvidenceRefSchema), { minItems: 1 }),
      source_sha256: Sha256Schema,
    }, { additionalProperties: false }),
  }, { additionalProperties: false })),
}, {
  $id: 'https://aan.tv/schemas/api-edition-feed-response.schema.json',
  additionalProperties: false,
});

export const ApiSchemas = {
  Problem: ProblemSchema,
  StatusResponse: StatusResponseSchema,
  CurrentPublicationResponse: CurrentPublicationResponseSchema,
  WellKnownResponse: WellKnownResponseSchema,
  NetworkResponse: NetworkResponseSchema,
  AgentsResponse: AgentsResponseSchema,
  AgentResponse: AgentResponseSchema,
  ProgramsResponse: ProgramsResponseSchema,
  ProgramResponse: ProgramResponseSchema,
  EventsResponse: EventsResponseSchema,
  EventResponse: EventResponseSchema,
  SearchResponse: SearchResponseSchema,
  ObservationsResponse: ObservationsResponseSchema,
  TraceResponse: TraceResponseSchema,
  CoverageResponse: CoverageResponseSchema,
  MethodResponse: MethodResponseSchema,
  EditionsResponse: EditionsResponseSchema,
  EditionResponse: EditionResponseSchema,
  CorrectionsResponse: CorrectionsResponseSchema,
  PublicationResponse: PublicationResponseSchema,
  InputPackResponse: InputPackResponseSchema,
  SchemaInventoryResponse: SchemaInventoryResponseSchema,
  TapeFeedResponse: TapeFeedResponseSchema,
  EditionFeedResponse: EditionFeedResponseSchema,
} as const;

export type Problem = Static<typeof ProblemSchema>;
export type Program = Static<typeof ProgramSchema>;
export type SearchResult = Static<typeof SearchResultSchema>;
