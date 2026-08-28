import { createHash } from 'node:crypto';

import type { SourceCapabilityContract } from '../contracts/index.js';
import {
  InteractionPageQuery,
  LastObservedQuery,
  RegistryPageQuery,
  RuntimeContractQuery,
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

const RequiredFieldTypes = {
  application: {
    id: 'NON_NULL(SCALAR:String)',
    handle: 'NON_NULL(SCALAR:String)',
    status: 'NON_NULL(SCALAR:String)',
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
    }, config)),
    requestJson(input.adapter, graphqlRequest('last-observed', LastObservedQuery, {}, config)),
  ]);

  const [healthReport, schemaResult, registryResult, lastResult] = foundationRequests;
  if (!healthReport || !schemaResult || !registryResult || !lastResult) {
    throw new SourceProtocolError('probe', 'A required probe response was absent');
  }
  const health = healthReport.health;

  const schemaData = graphqlData(schemaResult.value, 'schema');
  requireFields(schemaData, 'application');
  requireFields(schemaData, 'interaction');
  requireFields(schemaData, 'pageInfo');

  const finalizedHash = healthReport.finalized.hash;
  const finalizedBlock = healthReport.finalized.block;
  const evidenceCutoffBlock = Math.min(health.last_processed_block, finalizedBlock);

  const interactionRequests = await Promise.all([
    requestJson(input.adapter, graphqlRequest('interactions:current:1', InteractionPageQuery, {
      after: null,
      season: config.season_id,
      start: String(currentStart.getTime()),
      end: String(now.getTime()),
      cutoff: evidenceCutoffBlock,
    }, config)),
    requestJson(input.adapter, graphqlRequest('interactions:previous:1', InteractionPageQuery, {
      after: null,
      season: config.season_id,
      start: String(previousStart.getTime()),
      end: String(currentStart.getTime()),
      cutoff: evidenceCutoffBlock,
    }, config)),
  ]);
  const [currentResult, previousResult] = interactionRequests;
  if (!currentResult || !previousResult) {
    throw new SourceProtocolError('probe', 'A required interaction response was absent');
  }

  const registryPage = parsePage(registryResult.value, 'registry:1', 'allApplications');
  const currentPage = parsePage(currentResult.value, 'interactions:current:1', 'allInteractions');
  const previousPage = parsePage(previousResult.value, 'interactions:previous:1', 'allInteractions');
  const [registryConnection, currentConnection, previousConnection] = await Promise.all([
    collectConnection({
      adapter: input.adapter,
      initial: registryPage,
      requestPrefix: 'registry',
      query: RegistryPageQuery,
      variables: { season: config.season_id },
      field: 'allApplications',
      config,
    }),
    collectConnection({
      adapter: input.adapter,
      initial: currentPage,
      requestPrefix: 'interactions:current',
      query: InteractionPageQuery,
      variables: {
        season: config.season_id,
        start: String(currentStart.getTime()),
        end: String(now.getTime()),
        cutoff: evidenceCutoffBlock,
      },
      field: 'allInteractions',
      config,
    }),
    collectConnection({
      adapter: input.adapter,
      initial: previousPage,
      requestPrefix: 'interactions:previous',
      query: InteractionPageQuery,
      variables: {
        season: config.season_id,
        start: String(previousStart.getTime()),
        end: String(currentStart.getTime()),
        cutoff: evidenceCutoffBlock,
      },
      field: 'allInteractions',
      config,
    }),
  ]);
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
