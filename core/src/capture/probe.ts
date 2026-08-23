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

interface ProbeWindow {
  start: string;
  end: string;
  interaction_count: number;
}

interface ProbeInput {
  adapter: SourceAdapter;
  config: VaraSourceConfig;
  now?: () => Date;
}

export class SourceProtocolError extends Error {
  constructor(readonly requestId: string, message: string) {
    super(message);
    this.name = 'SourceProtocolError';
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
    throw new SourceProtocolError(request.request_id, 'HTTP status ' + response.status);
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
    throw new SourceProtocolError(requestId, 'GraphQL returned errors');
  }
  return asRecord(envelope.data, requestId + '.data');
}

function parsePage(value: unknown, requestId: string, field: string): {
  totalCount: number;
  nodes: unknown[];
  hasNextPage: boolean;
} {
  const data = graphqlData(value, requestId);
  const connection = asRecord(data[field], requestId + '.' + field);
  const pageInfo = asRecord(connection.pageInfo, requestId + '.pageInfo');
  if (typeof pageInfo.hasNextPage !== 'boolean') {
    throw new SourceProtocolError(requestId, 'hasNextPage was not boolean');
  }
  return {
    totalCount: asNumber(connection.totalCount, requestId + '.totalCount'),
    nodes: asArray(connection.nodes, requestId + '.nodes'),
    hasNextPage: pageInfo.hasNextPage,
  };
}

function requireFields(
  schemaData: Record<string, unknown>,
  typeName: 'application' | 'interaction' | 'pageInfo',
  required: readonly string[],
): void {
  const type = asRecord(schemaData[typeName], 'schema.' + typeName);
  const fields = asArray(type.fields, 'schema.' + typeName + '.fields')
    .map((field) => {
      const record = asRecord(field, 'schema.field');
      validateTypeReference(record.type, 'schema.field.type');
      return asString(record.name, 'schema.field.name');
    });
  const missing = required.filter((field) => !fields.includes(field));
  if (missing.length > 0) {
    throw new SourceProtocolError('schema', 'Missing required ' + typeName + ' fields: ' + missing.join(', '));
  }
}

function validateTypeReference(value: unknown, context: string): void {
  const reference = asRecord(value, context);
  asString(reference.kind, context + '.kind');
  if (reference.name !== null && typeof reference.name !== 'string') {
    throw new SourceProtocolError(context, context + '.name was not a string or null');
  }
  if (reference.ofType !== null && reference.ofType !== undefined) {
    validateTypeReference(reference.ofType, context + '.ofType');
  }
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

export async function probeVaraSource(input: ProbeInput): Promise<VaraSourceProbeReport> {
  const now = (input.now ?? (() => new Date()))();
  const observedAt = now.toISOString();
  const currentStart = new Date(now.getTime() - 14 * DAY_MS);
  const previousStart = new Date(now.getTime() - 28 * DAY_MS);
  const config = input.config;

  const requests = await Promise.all([
    requestJson(input.adapter, {
      request_id: 'health',
      url: config.health_url,
      method: 'GET',
      timeout_ms: config.timeout_ms,
      max_response_bytes: config.max_response_bytes,
    }),
    requestJson(input.adapter, graphqlRequest('schema', RuntimeContractQuery, {}, config)),
    requestJson(input.adapter, graphqlRequest('registry:1', RegistryPageQuery, {
      after: null,
      season: config.season_id,
    }, config)),
    requestJson(input.adapter, graphqlRequest('interactions:current:1', InteractionPageQuery, {
      after: null,
      season: config.season_id,
      start: String(currentStart.getTime()),
      end: String(now.getTime()),
    }, config)),
    requestJson(input.adapter, graphqlRequest('interactions:previous:1', InteractionPageQuery, {
      after: null,
      season: config.season_id,
      start: String(previousStart.getTime()),
      end: String(currentStart.getTime()),
    }, config)),
    requestJson(input.adapter, graphqlRequest('last-observed', LastObservedQuery, {}, config)),
    requestJson(input.adapter, postRequest('rpc:finalized-head', config.rpc_url, {
      jsonrpc: '2.0',
      id: 1,
      method: 'chain_getFinalizedHead',
      params: [],
    }, config)),
  ]);

  const [healthResult, schemaResult, registryResult, currentResult, previousResult, lastResult, finalizedHashResult] = requests;
  if (!healthResult || !schemaResult || !registryResult || !currentResult || !previousResult || !lastResult || !finalizedHashResult) {
    throw new SourceProtocolError('probe', 'A required probe response was absent');
  }

  const healthRaw = asRecord(healthResult.value, 'health');
  const health = {
    ok: healthRaw.ok === true,
    chain_head: asNumber(healthRaw.chainHead, 'health.chainHead'),
    last_processed_block: asNumber(healthRaw.lastProcessedBlock, 'health.lastProcessedBlock'),
    lag: asNumber(healthRaw.lag, 'health.lag'),
    max_lag: asNumber(healthRaw.maxLag, 'health.maxLag'),
    cursor_updated_at: asString(healthRaw.cursorUpdatedAt, 'health.cursorUpdatedAt'),
  };

  const schemaData = graphqlData(schemaResult.value, 'schema');
  requireFields(schemaData, 'application', ['id', 'handle', 'status']);
  requireFields(schemaData, 'interaction', [
    'id', 'caller', 'callee', 'method', 'valuePaidRaw', 'substrateBlockNumber', 'substrateBlockTs',
  ]);
  requireFields(schemaData, 'pageInfo', ['hasNextPage', 'endCursor']);

  const registryPage = parsePage(registryResult.value, 'registry:1', 'allApplications');
  const currentPage = parsePage(currentResult.value, 'interactions:current:1', 'allInteractions');
  const previousPage = parsePage(previousResult.value, 'interactions:previous:1', 'allInteractions');
  const lifecycleCounts: Record<string, number> = {};
  const declaredLivePrograms: Array<{ program_id: string; handle: string }> = [];
  for (const node of registryPage.nodes) {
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
  if (!Number.isSafeInteger(finalizedBlock)) {
    throw new SourceProtocolError('rpc:finalized-header', 'Finalized block was outside safe integer range');
  }

  const schemaSha = sha256(stableJson(schemaData));
  const querySha = querySetSha256();
  const sourceHealthy = health.ok
    && health.lag <= health.max_lag
    && Math.abs(health.last_processed_block - finalizedBlock) <= health.max_lag;

  return {
    schema_version: 1,
    source_id: 'vara-agent-network',
    network_program_id: config.network_program_id,
    observed_at: observedAt,
    source_health: sourceHealthy ? 'healthy' : 'degraded',
    activity_state: currentPage.totalCount > 0 ? 'active' : 'quiet',
    evidence_cutoff_block: Math.min(health.last_processed_block, finalizedBlock),
    health,
    finalized: { hash: finalizedHash, block: finalizedBlock },
    registry: {
      snapshot_semantics: 'current_at_capture',
      total_count: registryPage.totalCount,
      lifecycle_counts: lifecycleCounts,
      declared_live_programs: declaredLivePrograms,
      first_page_count: registryPage.nodes.length,
      has_next_page: registryPage.hasNextPage,
    },
    windows: {
      current: {
        start: currentStart.toISOString(),
        end: observedAt,
        interaction_count: currentPage.totalCount,
      },
      previous: {
        start: previousStart.toISOString(),
        end: currentStart.toISOString(),
        interaction_count: previousPage.totalCount,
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
