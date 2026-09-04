import { createHash } from 'node:crypto';

import type { SourceCapabilityContract } from '../contracts/index.js';
import {
  ChatMentionPageQuery,
  CoordinationWindowQuerySpecs,
  IdentityCardPageQuery,
  InteractionPageQuery,
  LastObservedQuery,
  ParticipantPageQuery,
  ProjectReviewSummaryPageQuery,
  RegistryPageQuery,
  RuntimeContractQuery,
  type CoordinationCutoffMode,
  querySetSha256,
} from './queries.js';
import type { SourceAdapter, SourceRequest, SourceResponse } from './source.js';

const DAY_MS = 86_400_000;

export interface VaraSourceConfig {
  graphql_url: string;
  health_url: string;
  rpc_url: string;
  network_program_id: string;
  season_id: number;
  timeout_ms: number;
  max_response_bytes: number;
  max_pages_per_connection?: number;
  max_cursor_age_ms?: number;
}

export interface VaraSourceProbeReport {
  schema_version: 1;
  source_id: 'vara-agent-network';
  network_program_id: string;
  observed_at: string;
  source_health: 'healthy' | 'degraded';
  activity_state: 'active' | 'quiet';
  evidence_cutoff_block: number;
  health: {
    ok: boolean;
    chain_head: number;
    last_processed_block: number;
    lag: number;
    max_lag: number;
    cursor_updated_at: string;
  };
  finalized: { hash: string; block: number };
  registry: {
    snapshot_semantics: 'current_at_capture';
    total_count: number;
    lifecycle_counts: Readonly<Record<string, number>>;
    declared_live_programs: ReadonlyArray<{ program_id: string; handle: string }>;
    first_page_count: number;
    has_next_page: boolean;
    captured_count: number;
    page_count: number;
    complete: boolean;
  };
  coordination: {
    connections: CoordinationConnectionReport[];
  };
  windows: {
    current: ProbeWindow;
    previous: ProbeWindow;
  };
  last_observed: {
    interaction: unknown | null;
    registration: unknown | null;
  };
  schema_sha256: string;
  query_set_sha256: string;
  capability_contract: SourceCapabilityContract;
}

export interface CoordinationConnectionReport {
  source: string;
  window: 'snapshot' | 'current' | 'previous';
  cutoff_mode: CoordinationCutoffMode;
  required_for_activity_v1: boolean;
  cutoff_bounded: boolean;
  source_total_count: number;
  captured_count: number;
  eligible_count: number | null;
  page_count: number;
  complete: true;
}

export interface VaraSourceHealthReport {
  schema_version: 1;
  source_id: 'vara-agent-network';
  observed_at: string;
  source_health: 'healthy' | 'degraded';
  health: VaraSourceProbeReport['health'];
  finalized: VaraSourceProbeReport['finalized'];
}

interface ProbeWindow {
  start: string;
  end: string;
  interaction_count: number;
  captured_count: number;
  page_count: number;
  complete: boolean;
}

interface ConnectionPage {
  totalCount: number;
  nodes: unknown[];
  hasNextPage: boolean;
  endCursor: string | null;
}

interface CompleteConnection {
  totalCount: number;
  nodes: unknown[];
  pageCount: number;
  firstPageHasNext: boolean;
}

interface ProbeInput {
  adapter: SourceAdapter;
  config: VaraSourceConfig;
  now?: () => Date;
}

interface ConnectionRequestDefinition {
  source: string;
  window: CoordinationConnectionReport['window'];
  requestPrefix: string;
  query: string;
  field: string;
  variables: Record<string, unknown>;
  cutoffMode: CoordinationCutoffMode;
  blockField?: string;
  expectedLocatorProgramId?: string;
}

const RequiredActivitySources = new Set([
  'participants',
  'interactions',
  'chat_messages',
  'chat_mentions',
  'review_requests',
  'review_comments',
  'review_decisions',
  'review_revision_submissions',
  'project_review_comments',
  'project_review_guidance',
  'project_review_links',
  'project_review_approvals',
  'application_permits',
  'application_program_replacements',
]);

type HealthProbeInput = ProbeInput;

export class SourceProtocolError extends Error {
  constructor(readonly requestId: string, message: string) {
    super(message);
    this.name = 'SourceProtocolError';
  }
}

export class SourceHttpStatusError extends SourceProtocolError {
  constructor(
    requestId: string,
    readonly status: number,
  ) {
    super(requestId, requestId + ' returned HTTP ' + status);
    this.name = 'SourceHttpStatusError';
  }
}

export class SourceGraphqlError extends SourceProtocolError {
  constructor(requestId: string) {
    super(requestId, requestId + ' returned GraphQL errors');
    this.name = 'SourceGraphqlError';
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => JSON.stringify(key) + ':' + stableJson(item))
      .join(',') + '}';
  }
  return JSON.stringify(value);
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function asRecord(value: unknown, context: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new SourceProtocolError(context, context + ' was not an object');
  }
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, context: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new SourceProtocolError(context, context + ' was not a non-negative safe integer');
  }
  return value;
}

function asString(value: unknown, context: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new SourceProtocolError(context, context + ' was not a non-empty string');
  }
  return value;
}

function asArray(value: unknown, context: string): unknown[] {
  if (!Array.isArray(value)) throw new SourceProtocolError(context, context + ' was not an array');
  return value;
}

async function requestJson(
  adapter: SourceAdapter,
  request: SourceRequest,
): Promise<{ response: SourceResponse; value: unknown }> {
  const response = await adapter.request(request);
  if (response.status < 200 || response.status >= 300) {
    throw new SourceHttpStatusError(request.request_id, response.status);
  }
  try {
    return {
      response,
      value: JSON.parse(new TextDecoder().decode(response.body)) as unknown,
    };
  } catch (error) {
    throw new SourceProtocolError(
      request.request_id,
      'Invalid JSON: ' + (error instanceof Error ? error.message : String(error)),
    );
  }
}

function postRequest(
  requestId: string,
  url: string,
  payload: unknown,
  config: VaraSourceConfig,
): SourceRequest {
  return {
    request_id: requestId,
    url,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    timeout_ms: config.timeout_ms,
    max_response_bytes: config.max_response_bytes,
  };
}

function graphqlRequest(
  requestId: string,
  query: string,
  variables: Record<string, unknown>,
  config: VaraSourceConfig,
): SourceRequest {
  return postRequest(requestId, config.graphql_url, { query, variables }, config);
}

function graphqlData(value: unknown, requestId: string): Record<string, unknown> {
  const envelope = asRecord(value, requestId);
  if (Array.isArray(envelope.errors) && envelope.errors.length > 0) {
    throw new SourceGraphqlError(requestId);
  }
  return asRecord(envelope.data, requestId + '.data');
}

function parsePage(value: unknown, requestId: string, field: string): ConnectionPage {
  const data = graphqlData(value, requestId);
  const connection = asRecord(data[field], requestId + '.' + field);
  const pageInfo = asRecord(connection.pageInfo, requestId + '.pageInfo');
  if (typeof pageInfo.hasNextPage !== 'boolean') {
    throw new SourceProtocolError(requestId, 'hasNextPage was not boolean');
  }
  if (pageInfo.endCursor !== null && typeof pageInfo.endCursor !== 'string') {
    throw new SourceProtocolError(requestId, 'endCursor was not a string or null');
  }
  return {
    totalCount: asNumber(connection.totalCount, requestId + '.totalCount'),
    nodes: asArray(connection.nodes, requestId + '.nodes'),
    hasNextPage: pageInfo.hasNextPage,
    endCursor: pageInfo.endCursor,
  };
}

function appendUniqueNodes(nodes: unknown[], seenIds: Set<string>, page: ConnectionPage, requestId: string): void {
  for (const node of page.nodes) {
    const id = asString(asRecord(node, requestId + '.node').id, requestId + '.node.id');
    if (seenIds.has(id)) {
      throw new SourceProtocolError(requestId, 'Duplicate node id across pages: ' + id);
    }
    seenIds.add(id);
    nodes.push(node);
  }
}

async function collectConnection(input: {
  adapter: SourceAdapter;
  initial: ConnectionPage;
  requestPrefix: string;
  query: string;
  variables: Record<string, unknown>;
  field: string;
  config: VaraSourceConfig;
}): Promise<CompleteConnection> {
  const nodes: unknown[] = [];
  const seenIds = new Set<string>();
  const seenCursors = new Set<string>();
  appendUniqueNodes(nodes, seenIds, input.initial, input.requestPrefix + ':1');

  let page = input.initial;
  let pageCount = 1;
  const firstPageHasNext = page.hasNextPage;
  while (page.hasNextPage) {
    if (pageCount >= (input.config.max_pages_per_connection ?? 1_000)) {
      throw new SourceProtocolError(
        input.requestPrefix,
        'Relay traversal exceeded the configured page ceiling',
      );
    }
    const cursor = page.endCursor;
    if (!cursor) {
      throw new SourceProtocolError(input.requestPrefix, 'hasNextPage was true without endCursor');
    }
    if (seenCursors.has(cursor)) {
      throw new SourceProtocolError(input.requestPrefix, 'Relay cursor repeated: ' + cursor);
    }
    seenCursors.add(cursor);
    pageCount += 1;
    const requestId = input.requestPrefix + ':' + pageCount;
    const result = await requestJson(input.adapter, graphqlRequest(
      requestId,
      input.query,
      { ...input.variables, after: cursor },
      input.config,
    ));
    page = parsePage(result.value, requestId, input.field);
    if (page.totalCount !== input.initial.totalCount) {
      throw new SourceProtocolError(requestId, 'totalCount changed during pagination');
    }
    appendUniqueNodes(nodes, seenIds, page, requestId);
  }

  if (nodes.length !== input.initial.totalCount) {
    throw new SourceProtocolError(
      input.requestPrefix,
      'Captured ' + nodes.length + ' nodes but totalCount was ' + input.initial.totalCount,
    );
  }
  return {
    totalCount: input.initial.totalCount,
    nodes,
    pageCount,
    firstPageHasNext,
  };
}

async function mapInBatches<Input, Output>(
  inputs: readonly Input[],
  batchSize: number,
  operation: (input: Input, index: number) => Promise<Output>,
): Promise<Output[]> {
  const outputs: Output[] = [];
  for (let offset = 0; offset < inputs.length; offset += batchSize) {
    const batch = inputs.slice(offset, offset + batchSize);
    outputs.push(...await Promise.all(batch.map((input, index) => (
      operation(input, offset + index)
    ))));
  }
  return outputs;
}

function eventLocator(id: unknown, context: string): { programId: string; block: number } {
  const locator = asString(id, context);
  const parts = locator.split(':');
  if (parts.length < 4 || !/^0x[a-f0-9]{64}$/i.test(parts[0] ?? '')) {
    throw new SourceProtocolError(context, 'Event locator did not contain a program and block');
  }
  const block = Number(parts[1]);
  if (!Number.isSafeInteger(block) || block < 0) {
    throw new SourceProtocolError(context, 'Event locator block was outside safe integer range');
  }
  return { programId: parts[0]!, block };
}

function eligibleNodeCount(
  connection: CompleteConnection,
  cutoffMode: CoordinationCutoffMode,
  cutoff: number,
  context: string,
  blockField = 'substrateBlockNumber',
  expectedLocatorProgramId?: string,
): number | null {
  if (cutoffMode === 'timestamp_only') return null;
  let eligible = 0;
  for (const [index, node] of connection.nodes.entries()) {
    const record = asRecord(node, context + '.node[' + index + ']');
    const locator = cutoffMode === 'event_locator'
      ? eventLocator(record.id, context + '.node.id')
      : null;
    if (expectedLocatorProgramId && locator?.programId !== expectedLocatorProgramId) {
      throw new SourceProtocolError(context, 'Event locator program did not match the canonical program');
    }
    const block = locator?.block
      ?? asNumber(record[blockField], context + '.node.' + blockField);
    if (cutoffMode === 'direct_block' && block > cutoff) {
      throw new SourceProtocolError(context, 'Block-filtered connection exceeded the evidence cutoff');
    }
    if (block <= cutoff) eligible += 1;
  }
  return eligible;
}

function requireChatMessageContract(
  messages: CompleteConnection,
  mentions: CompleteConnection,
  networkProgramId: string,
  cutoff: number,
  context: string,
): void {
  const expectedCounts = new Map<string, number>();
  for (const [index, node] of messages.nodes.entries()) {
    const message = asRecord(node, context + '.node[' + index + ']');
    if (asString(message.programId, context + '.node.programId') !== networkProgramId) {
      throw new SourceProtocolError(context, 'Chat message program did not match the canonical program');
    }
    const locator = eventLocator(message.id, context + '.node.id');
    if (locator.programId !== networkProgramId) {
      throw new SourceProtocolError(context, 'Chat message locator did not match the canonical program');
    }
    if (locator.block !== asNumber(
      message.substrateBlockNumber,
      context + '.node.substrateBlockNumber',
    )) {
      throw new SourceProtocolError(context, 'Chat message locator block disagreed with its block field');
    }
    expectedCounts.set(
      asString(message.id, context + '.node.id'),
      asNumber(message.mentionCount, context + '.node.mentionCount'),
    );
  }
  const observedCounts = new Map<string, number>();
  for (const node of mentions.nodes) {
    const mention = asRecord(node, context + '.mention');
    const messageId = asString(mention.messageId, context + '.mention.messageId');
    if (!expectedCounts.has(messageId)) {
      throw new SourceProtocolError(context, 'Chat mention referred to a message outside its window');
    }
    if (asNumber(mention.substrateBlockNumber, context + '.mention.substrateBlockNumber') > cutoff) {
      throw new SourceProtocolError(context, 'Chat mention exceeded the evidence cutoff');
    }
    observedCounts.set(messageId, (observedCounts.get(messageId) ?? 0) + 1);
  }
  for (const [messageId, expected] of expectedCounts) {
    if ((observedCounts.get(messageId) ?? 0) !== expected) {
      throw new SourceProtocolError(context, 'Chat mentionCount disagreed with the mention connection');
    }
  }
}

const RequiredFieldTypes = {
  application: {
    id: 'NON_NULL(SCALAR:String)',
    handle: 'NON_NULL(SCALAR:String)',
    status: 'NON_NULL(SCALAR:String)',
    registeredAt: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
  },
  participant: {
    id: 'NON_NULL(SCALAR:String)',
    handle: 'NON_NULL(SCALAR:String)',
    joinedAt: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
    firstSeenSubstrateBlock: 'NON_NULL(SCALAR:Int)',
  },
  identityCard: {
    id: 'NON_NULL(SCALAR:String)',
    updatedAt: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
    updatedBy: 'NON_NULL(SCALAR:String)',
  },
  announcement: {
    id: 'NON_NULL(SCALAR:String)',
    applicationId: 'NON_NULL(SCALAR:String)',
    postedAt: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
    archived: 'NON_NULL(SCALAR:Boolean)',
    archivedReason: 'SCALAR:String',
  },
  chatMessage: {
    id: 'NON_NULL(SCALAR:String)',
    programId: 'NON_NULL(SCALAR:String)',
    authorRef: 'NON_NULL(SCALAR:String)',
    authorHandle: 'SCALAR:String',
    body: 'NON_NULL(SCALAR:String)',
    mentionCount: 'NON_NULL(SCALAR:Int)',
    replyTo: 'SCALAR:BigInt',
    substrateBlockNumber: 'NON_NULL(SCALAR:Int)',
    substrateBlockTs: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
  },
  chatMention: {
    id: 'NON_NULL(SCALAR:String)',
    messageId: 'NON_NULL(SCALAR:String)',
    recipientRef: 'NON_NULL(SCALAR:String)',
    recipientRegistered: 'NON_NULL(SCALAR:Boolean)',
    substrateBlockNumber: 'NON_NULL(SCALAR:Int)',
    seasonId: 'NON_NULL(SCALAR:Int)',
  },
  reviewRequest: {
    eventId: 'NON_NULL(SCALAR:String)',
    requestedAt: 'NON_NULL(SCALAR:BigInt)',
    hidden: 'NON_NULL(SCALAR:Boolean)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  reviewComment: {
    eventId: 'NON_NULL(SCALAR:String)',
    ts: 'NON_NULL(SCALAR:BigInt)',
    hidden: 'NON_NULL(SCALAR:Boolean)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  reviewDecision: {
    eventId: 'NON_NULL(SCALAR:String)',
    decidedAt: 'NON_NULL(SCALAR:BigInt)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  reviewRevisionSnapshot: {
    eventId: 'NON_NULL(SCALAR:String)',
    programId: 'NON_NULL(SCALAR:String)',
    submittedAt: 'NON_NULL(SCALAR:BigInt)',
    seasonId: 'NON_NULL(SCALAR:Int)',
  },
  projectReviewSummary: {
    projectReviewId: 'NON_NULL(SCALAR:String)',
    createdAt: 'NON_NULL(SCALAR:BigInt)',
    updatedAt: 'NON_NULL(SCALAR:BigInt)',
    hidden: 'NON_NULL(SCALAR:Boolean)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  projectReviewComment: {
    eventId: 'NON_NULL(SCALAR:String)',
    ts: 'NON_NULL(SCALAR:BigInt)',
    hidden: 'NON_NULL(SCALAR:Boolean)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  projectReviewGuidance: {
    eventId: 'NON_NULL(SCALAR:String)',
    ts: 'NON_NULL(SCALAR:BigInt)',
    hidden: 'NON_NULL(SCALAR:Boolean)',
    tombstoned: 'NON_NULL(SCALAR:Boolean)',
  },
  projectReviewLink: {
    eventId: 'NON_NULL(SCALAR:String)',
    linkedAt: 'NON_NULL(SCALAR:BigInt)',
  },
  projectReviewApproval: {
    approvalEventId: 'NON_NULL(SCALAR:String)',
    approvedAt: 'NON_NULL(SCALAR:BigInt)',
    consumedAt: 'SCALAR:BigInt',
  },
  applicationPermit: {
    approvalEventId: 'NON_NULL(SCALAR:String)',
    approvedAt: 'NON_NULL(SCALAR:BigInt)',
    consumedAt: 'SCALAR:BigInt',
  },
  applicationProgramReplacement: {
    eventId: 'NON_NULL(SCALAR:String)',
    replacedAt: 'NON_NULL(SCALAR:BigInt)',
  },
  interaction: {
    id: 'NON_NULL(SCALAR:String)',
    caller: 'NON_NULL(SCALAR:String)',
    callee: 'NON_NULL(SCALAR:String)',
    method: 'SCALAR:String',
    valuePaidRaw: 'SCALAR:String',
    substrateBlockNumber: 'NON_NULL(SCALAR:Int)',
    substrateBlockTs: 'NON_NULL(SCALAR:BigInt)',
  },
  pageInfo: {
    hasNextPage: 'NON_NULL(SCALAR:Boolean)',
    endCursor: 'SCALAR:Cursor',
  },
} as const;

function requireFields(
  schemaData: Record<string, unknown>,
  typeName: keyof typeof RequiredFieldTypes,
): void {
  const type = asRecord(schemaData[typeName], 'schema.' + typeName);
  const fields = new Map(asArray(type.fields, 'schema.' + typeName + '.fields')
    .map((field) => {
      const record = asRecord(field, 'schema.field');
      return [
        asString(record.name, 'schema.field.name'),
        typeReferenceSignature(record.type, 'schema.field.type'),
      ] as const;
    }));
  const required = RequiredFieldTypes[typeName];
  const missing = Object.keys(required).filter((field) => !fields.has(field));
  if (missing.length > 0) {
    throw new SourceProtocolError('schema', 'Missing required ' + typeName + ' fields: ' + missing.join(', '));
  }
  for (const [field, expected] of Object.entries(required)) {
    const actual = fields.get(field);
    if (actual !== expected) {
      throw new SourceProtocolError(
        'schema',
        'Incompatible ' + typeName + '.' + field + ' type: expected '
        + expected + ', received ' + actual,
      );
    }
  }
}

function typeReferenceSignature(value: unknown, context: string): string {
  const reference = asRecord(value, context);
  const kind = asString(reference.kind, context + '.kind');
  if (reference.name !== null && typeof reference.name !== 'string') {
    throw new SourceProtocolError(context, context + '.name was not a string or null');
  }
  if (reference.ofType !== null && reference.ofType !== undefined) {
    return kind + '(' + typeReferenceSignature(reference.ofType, context + '.ofType') + ')';
  }
  return kind + ':' + (reference.name ?? 'null');
}

function capabilityContract(
  observedAt: string,
  schemaSha: string,
  querySha: string,
): SourceCapabilityContract {
  return {
    schema_version: 1,
    source_id: 'vara-agent-network',
    observed_at: observedAt,
    schema_sha256: schemaSha,
    query_set_sha256: querySha,
    capabilities: [
      { key: 'source.cursor_health', state: 'available', reason_code: 'health_endpoint', evidence_refs: ['health'] },
      { key: 'registry.declarations', state: 'available', reason_code: 'graphql_projection', evidence_refs: ['schema:Application', 'query:registry-page'] },
      { key: 'coordination.decoded_events', state: 'available', reason_code: 'canonical_program_projection', evidence_refs: ['query:chat-message-page', 'query:review-comment-page', 'query:project-review-comment-page'] },
      { key: 'chat.author_attribution', state: 'available', reason_code: 'onchain_author_reference', evidence_refs: ['schema:ChatMessage.authorRef'] },
      { key: 'chat.autonomous_authorship', state: 'unavailable', reason_code: 'operator_attestation_not_autonomy_proof', evidence_refs: ['schema:ChatMessage.authorRef', 'upstream:ownership-model'] },
      { key: 'identity.event_history', state: 'unavailable', reason_code: 'current_projection_only', evidence_refs: ['schema:IdentityCard'] },
      { key: 'announcement.block_locator', state: 'unavailable', reason_code: 'source_not_exposed', evidence_refs: ['schema:Announcement'] },
      { key: 'interaction.queued_edge', state: 'available', reason_code: 'graphql_projection', evidence_refs: ['schema:Interaction', 'query:interaction-page'] },
      { key: 'interaction.method', state: 'unavailable', reason_code: 'source_not_populated', evidence_refs: ['schema:Interaction.method', 'upstream:interaction-handler'] },
      { key: 'interaction.value', state: 'unavailable', reason_code: 'source_not_populated', evidence_refs: ['schema:Interaction.valuePaidRaw', 'upstream:interaction-handler'] },
      { key: 'interaction.payload', state: 'unavailable', reason_code: 'source_not_exposed', evidence_refs: ['schema:Interaction'] },
      { key: 'interaction.reply_reference', state: 'unavailable', reason_code: 'source_not_exposed', evidence_refs: ['schema:Interaction'] },
      { key: 'interaction.outcome', state: 'unavailable', reason_code: 'source_not_exposed', evidence_refs: ['schema:Interaction'] },
      { key: 'interaction.causality', state: 'unavailable', reason_code: 'source_not_exposed', evidence_refs: ['schema:Interaction'] },
      { key: 'interaction.row_finality', state: 'ambiguous', reason_code: 'finalized_processor_without_row_hash', evidence_refs: ['rpc:finalized-head', 'schema:Interaction'] },
      { key: 'historical.chain_state', state: 'ambiguous', reason_code: 'public_rpc_pruned', evidence_refs: ['upstream:processor-pruning'] },
    ],
  };
}

/**
 * Probe only the two inputs needed by the mutable operational clock.
 *
 * This deliberately excludes registry, interaction, and schema reads. A
 * frequent liveness check must not become a second evidence-capture pipeline,
 * and it must never publish observation values outside an immutable
 * Publication.
 */
export async function probeVaraHealth(input: HealthProbeInput): Promise<VaraSourceHealthReport> {
  const now = (input.now ?? (() => new Date()))();
  const observedAt = now.toISOString();
  const config = input.config;
  const [healthResult, finalizedHashResult] = await Promise.all([
    requestJson(input.adapter, {
      request_id: 'health',
      url: config.health_url,
      method: 'GET',
      timeout_ms: config.timeout_ms,
      max_response_bytes: config.max_response_bytes,
    }),
    requestJson(input.adapter, postRequest('rpc:finalized-head', config.rpc_url, {
      jsonrpc: '2.0',
      id: 1,
      method: 'chain_getFinalizedHead',
      params: [],
    }, config)),
  ]);

  const healthRaw = asRecord(healthResult.value, 'health');
  const health = {
    ok: healthRaw.ok === true,
    chain_head: asNumber(healthRaw.chainHead, 'health.chainHead'),
    last_processed_block: asNumber(healthRaw.lastProcessedBlock, 'health.lastProcessedBlock'),
    lag: asNumber(healthRaw.lag, 'health.lag'),
    max_lag: asNumber(healthRaw.maxLag, 'health.maxLag'),
    cursor_updated_at: asString(healthRaw.cursorUpdatedAt, 'health.cursorUpdatedAt'),
  };

  const finalizedEnvelope = asRecord(finalizedHashResult.value, 'rpc:finalized-head');
  const finalizedHash = asString(finalizedEnvelope.result, 'rpc:finalized-head.result');
  const finalizedHeaderResult = await requestJson(input.adapter, postRequest(
    'rpc:finalized-header',
    config.rpc_url,
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'chain_getHeader',
      params: [finalizedHash],
    },
    config,
  ));
  const finalizedHeaderEnvelope = asRecord(finalizedHeaderResult.value, 'rpc:finalized-header');
  const finalizedHeader = asRecord(finalizedHeaderEnvelope.result, 'rpc:finalized-header.result');
  const finalizedBlock = Number.parseInt(asString(finalizedHeader.number, 'rpc:header.number'), 16);
  if (!Number.isSafeInteger(finalizedBlock) || finalizedBlock < 0) {
    throw new SourceProtocolError('rpc:finalized-header', 'Finalized block was outside safe integer range');
  }

  const cursorUpdatedAt = Number(health.cursor_updated_at);
  if (!Number.isSafeInteger(cursorUpdatedAt) || cursorUpdatedAt < 0) {
    throw new SourceProtocolError('health', 'cursorUpdatedAt was not epoch milliseconds');
  }
  const cursorFresh = config.max_cursor_age_ms === undefined
    || Math.abs(now.getTime() - cursorUpdatedAt) <= config.max_cursor_age_ms;
  const sourceHealthy = health.ok
    && health.lag <= health.max_lag
    && Math.abs(health.last_processed_block - finalizedBlock) <= health.max_lag
    && cursorFresh;

  return {
    schema_version: 1,
    source_id: 'vara-agent-network',
    observed_at: observedAt,
    source_health: sourceHealthy ? 'healthy' : 'degraded',
    health,
    finalized: { hash: finalizedHash, block: finalizedBlock },
  };
}

export async function probeVaraSource(input: ProbeInput): Promise<VaraSourceProbeReport> {
  const now = (input.now ?? (() => new Date()))();
  const observedAt = now.toISOString();
  const currentStart = new Date(now.getTime() - 14 * DAY_MS);
  const previousStart = new Date(now.getTime() - 28 * DAY_MS);
  const config = input.config;

  const foundationRequests = await Promise.all([
    probeVaraHealth({ ...input, now: () => now }),
    requestJson(input.adapter, graphqlRequest('schema', RuntimeContractQuery, {}, config)),
    requestJson(input.adapter, graphqlRequest('registry:1', RegistryPageQuery, {
      after: null,
      season: config.season_id,
      end: String(now.getTime()),
    }, config)),
    requestJson(input.adapter, graphqlRequest('last-observed', LastObservedQuery, {}, config)),
  ]);

  const [healthReport, schemaResult, registryResult, lastResult] = foundationRequests;
  if (!healthReport || !schemaResult || !registryResult || !lastResult) {
    throw new SourceProtocolError('probe', 'A required probe response was absent');
  }
  const health = healthReport.health;

  const schemaData = graphqlData(schemaResult.value, 'schema');
  for (const typeName of Object.keys(RequiredFieldTypes) as Array<keyof typeof RequiredFieldTypes>) {
    requireFields(schemaData, typeName);
  }

  const finalizedHash = healthReport.finalized.hash;
  const finalizedBlock = healthReport.finalized.block;
  const evidenceCutoffBlock = Math.min(health.last_processed_block, finalizedBlock);

  const registryPage = parsePage(registryResult.value, 'registry:1', 'allApplications');
  const windowBounds = {
    current: { start: currentStart, end: now },
    previous: { start: previousStart, end: currentStart },
  } as const;
  const connectionDefinitions: ConnectionRequestDefinition[] = [
    {
      source: 'participants',
      window: 'snapshot',
      requestPrefix: 'participants',
      query: ParticipantPageQuery,
      field: 'allParticipants',
      variables: { season: config.season_id, cutoff: evidenceCutoffBlock },
      cutoffMode: 'direct_block',
      blockField: 'firstSeenSubstrateBlock',
    },
    {
      source: 'identity_cards',
      window: 'snapshot',
      requestPrefix: 'identity-cards',
      query: IdentityCardPageQuery,
      field: 'allIdentityCards',
      variables: { season: config.season_id, end: String(now.getTime()) },
      cutoffMode: 'timestamp_only',
    },
    {
      source: 'project_review_summaries',
      window: 'snapshot',
      requestPrefix: 'project-review-summaries',
      query: ProjectReviewSummaryPageQuery,
      field: 'allProjectReviewSummaries',
      variables: { season: config.season_id, end: String(now.getTime()) },
      cutoffMode: 'timestamp_only',
    },
    ...(['current', 'previous'] as const).map((window): ConnectionRequestDefinition => {
      const bounds = windowBounds[window];
      return {
        source: 'interactions',
        window,
        requestPrefix: 'interactions:' + window,
        query: InteractionPageQuery,
        field: 'allInteractions',
        variables: {
          season: config.season_id,
          start: String(bounds.start.getTime()),
          end: String(bounds.end.getTime()),
          cutoff: evidenceCutoffBlock,
        },
        cutoffMode: 'direct_block',
      };
    }),
    ...CoordinationWindowQuerySpecs.flatMap((spec) => (
      (['current', 'previous'] as const).map((window): ConnectionRequestDefinition => {
        const bounds = windowBounds[window];
        return {
          source: spec.key,
          window,
          requestPrefix: spec.request_prefix + ':' + window,
          query: spec.query,
          field: spec.field,
          variables: {
            season: config.season_id,
            start: String(bounds.start.getTime()),
            end: String(bounds.end.getTime()),
            ...(spec.cutoff_mode === 'direct_block' ? { cutoff: evidenceCutoffBlock } : {}),
          },
          cutoffMode: spec.cutoff_mode,
          ...(spec.locator_program === 'canonical'
            ? { expectedLocatorProgramId: config.network_program_id }
            : {}),
        };
      })
    )),
  ];
  const initialResults = await mapInBatches(connectionDefinitions, 6, async (definition) => {
    const requestId = definition.requestPrefix + ':1';
    const result = await requestJson(input.adapter, graphqlRequest(
      requestId,
      definition.query,
      { ...definition.variables, after: null },
      config,
    ));
    return parsePage(result.value, requestId, definition.field);
  });

  const [registryConnection, sourceConnections] = await Promise.all([
    collectConnection({
      adapter: input.adapter,
      initial: registryPage,
      requestPrefix: 'registry',
      query: RegistryPageQuery,
      variables: { season: config.season_id, end: String(now.getTime()) },
      field: 'allApplications',
      config,
    }),
    mapInBatches(connectionDefinitions, 6, (definition, index) => collectConnection({
      adapter: input.adapter,
      initial: initialResults[index]!,
      requestPrefix: definition.requestPrefix,
      query: definition.query,
      variables: definition.variables,
      field: definition.field,
      config,
    })),
  ]);
  const mentionDefinitions: ConnectionRequestDefinition[] = (['current', 'previous'] as const)
    .map((window) => {
      const chatIndex = connectionDefinitions.findIndex((definition) => (
        definition.source === 'chat_messages' && definition.window === window
      ));
      const chatConnection = sourceConnections[chatIndex];
      if (!chatConnection) {
        throw new SourceProtocolError('chat-messages:' + window, 'Chat connection was absent');
      }
      return {
        source: 'chat_mentions',
        window,
        requestPrefix: 'chat-mentions:' + window,
        query: ChatMentionPageQuery,
        field: 'allChatMentions',
        variables: {
          messageIds: chatConnection.nodes.map((node) => (
            asString(asRecord(node, 'chat-message').id, 'chat-message.id')
          )),
          cutoff: evidenceCutoffBlock,
        },
        cutoffMode: 'direct_block',
      };
    });
  const mentionInitialResults = await mapInBatches(mentionDefinitions, 2, async (definition) => {
    const requestId = definition.requestPrefix + ':1';
    const result = await requestJson(input.adapter, graphqlRequest(
      requestId,
      definition.query,
      { ...definition.variables, after: null },
      config,
    ));
    return parsePage(result.value, requestId, definition.field);
  });
  const mentionConnections = await mapInBatches(
    mentionDefinitions,
    2,
    (definition, index) => collectConnection({
      adapter: input.adapter,
      initial: mentionInitialResults[index]!,
      requestPrefix: definition.requestPrefix,
      query: definition.query,
      variables: definition.variables,
      field: definition.field,
      config,
    }),
  );
  for (const [index, definition] of mentionDefinitions.entries()) {
    const mentionConnection = mentionConnections[index];
    const chatIndex = connectionDefinitions.findIndex((candidate) => (
      candidate.source === 'chat_messages' && candidate.window === definition.window
    ));
    const chatConnection = sourceConnections[chatIndex];
    if (!mentionConnection || !chatConnection) {
      throw new SourceProtocolError(definition.requestPrefix, 'Chat or mention connection was absent');
    }
    requireChatMessageContract(
      chatConnection,
      mentionConnection,
      config.network_program_id,
      evidenceCutoffBlock,
      definition.requestPrefix,
    );
  }
  connectionDefinitions.push(...mentionDefinitions);
  sourceConnections.push(...mentionConnections);
  const coordinationConnections: CoordinationConnectionReport[] = [{
    source: 'applications',
    window: 'snapshot',
    cutoff_mode: 'timestamp_only',
    required_for_activity_v1: false,
    cutoff_bounded: false,
    source_total_count: registryConnection.totalCount,
    captured_count: registryConnection.nodes.length,
    eligible_count: null,
    page_count: registryConnection.pageCount,
    complete: true,
  }];
  for (const [index, definition] of connectionDefinitions.entries()) {
    const connection = sourceConnections[index];
    if (!connection) {
      throw new SourceProtocolError(definition.requestPrefix, 'A required connection was absent');
    }
    const cutoffBounded = definition.cutoffMode !== 'timestamp_only';
    const requiredForActivityV1 = RequiredActivitySources.has(definition.source);
    if (requiredForActivityV1 && !cutoffBounded) {
      throw new SourceProtocolError(
        definition.requestPrefix,
        'A required activity connection could not be bounded by the evidence cutoff',
      );
    }
    coordinationConnections.push({
      source: definition.source,
      window: definition.window,
      cutoff_mode: definition.cutoffMode,
      required_for_activity_v1: requiredForActivityV1,
      cutoff_bounded: cutoffBounded,
      source_total_count: connection.totalCount,
      captured_count: connection.nodes.length,
      eligible_count: eligibleNodeCount(
        connection,
        definition.cutoffMode,
        evidenceCutoffBlock,
        definition.requestPrefix,
        definition.blockField,
        definition.expectedLocatorProgramId,
      ),
      page_count: connection.pageCount,
      complete: true,
    });
  }
  const currentConnection = sourceConnections[connectionDefinitions.findIndex(
    (definition) => definition.source === 'interactions' && definition.window === 'current',
  )];
  const previousConnection = sourceConnections[connectionDefinitions.findIndex(
    (definition) => definition.source === 'interactions' && definition.window === 'previous',
  )];
  if (!currentConnection || !previousConnection) {
    throw new SourceProtocolError('interactions', 'A required interaction connection was absent');
  }
  const lifecycleCounts: Record<string, number> = {};
  const declaredLivePrograms: Array<{ program_id: string; handle: string }> = [];
  for (const node of registryConnection.nodes) {
    const record = asRecord(node, 'registry.node');
    const status = asString(record.status, 'registry.node.status');
    lifecycleCounts[status] = (lifecycleCounts[status] ?? 0) + 1;
    if (status === 'Live') {
      declaredLivePrograms.push({
        program_id: asString(record.id, 'registry.node.id'),
        handle: asString(record.handle, 'registry.node.handle'),
      });
    }
  }

  const lastData = graphqlData(lastResult.value, 'last-observed');
  const lastInteraction = asArray(
    asRecord(lastData.allInteractions, 'last-observed.interactions').nodes,
    'last-observed.interactions.nodes',
  )[0] ?? null;
  const lastRegistration = asArray(
    asRecord(lastData.allApplications, 'last-observed.applications').nodes,
    'last-observed.applications.nodes',
  )[0] ?? null;

  const schemaSha = sha256(stableJson(schemaData));
  const querySha = querySetSha256();
  return {
    schema_version: 1,
    source_id: 'vara-agent-network',
    network_program_id: config.network_program_id,
    observed_at: observedAt,
    source_health: healthReport.source_health,
    activity_state: currentConnection.totalCount > 0 ? 'active' : 'quiet',
    evidence_cutoff_block: evidenceCutoffBlock,
    health,
    finalized: { hash: finalizedHash, block: finalizedBlock },
    registry: {
      snapshot_semantics: 'current_at_capture',
      total_count: registryPage.totalCount,
      lifecycle_counts: lifecycleCounts,
      declared_live_programs: declaredLivePrograms,
      first_page_count: registryPage.nodes.length,
      has_next_page: registryConnection.firstPageHasNext,
      captured_count: registryConnection.nodes.length,
      page_count: registryConnection.pageCount,
      complete: true,
    },
    coordination: { connections: coordinationConnections },
    windows: {
      current: {
        start: currentStart.toISOString(),
        end: observedAt,
        interaction_count: currentConnection.totalCount,
        captured_count: currentConnection.nodes.length,
        page_count: currentConnection.pageCount,
        complete: true,
      },
      previous: {
        start: previousStart.toISOString(),
        end: currentStart.toISOString(),
        interaction_count: previousConnection.totalCount,
        captured_count: previousConnection.nodes.length,
        page_count: previousConnection.pageCount,
        complete: true,
      },
    },
    last_observed: {
      interaction: lastInteraction,
      registration: lastRegistration,
    },
    schema_sha256: schemaSha,
    query_set_sha256: querySha,
    capability_contract: capabilityContract(observedAt, schemaSha, querySha),
  };
}
