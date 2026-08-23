import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

import { openAcceptedCapture } from '../capture/index.js';
import { sha256Bytes } from '../capture/files.js';
import type { RecordedExchange, RequestManifest } from '../capture/recording.js';
import {
  ProjectionRecordRefSchema,
  ResolvedIdentitySchema,
  openIdentityIndex,
  type IdentityIndex,
  type ProjectionRecordRef,
  type ResolvedIdentity,
} from '../identity/index.js';
import { canonicalJson, compareText, contentSha256, stableId } from './canonical.js';

const Sha256Schema = Type.String({ pattern: '^[a-f0-9]{64}$' });
const IsoTimestampSchema = Type.String({
  pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
});

function unavailableCapabilitySchema(
  capabilityKey: string,
  reasonCode: 'source_not_exposed' | 'source_not_populated',
) {
  return Type.Object({
    state: Type.Literal('unavailable'),
    value: Type.Null(),
    capability_key: Type.Literal(capabilityKey),
    reason_code: Type.Literal(reasonCode),
  }, { additionalProperties: false });
}

const RowFinalityCapabilitySchema = Type.Object({
  state: Type.Literal('ambiguous'),
  value: Type.Null(),
  capability_key: Type.Literal('interaction.row_finality'),
  reason_code: Type.Literal('finalized_processor_without_row_hash'),
}, { additionalProperties: false });

export const NormalizedObservationSchema = Type.Object({
  schema_version: Type.Literal(1),
  normalization_version: Type.Literal('normalization-v1'),
  observation_id: Type.String({ pattern: '^obs_[a-f0-9]{64}$' }),
  observation_fact_sha256: Sha256Schema,
  source_id: Type.Literal('vara-agent-network'),
  source_record_id: Type.String({ minLength: 1 }),
  window_kind: Type.Union([Type.Literal('current'), Type.Literal('previous')]),
  event: Type.Object({
    source_kind: Type.String({ minLength: 1 }),
    observation_kind: Type.Literal('queued_message'),
    block_number: Type.Integer({ minimum: 0 }),
    timestamp_iso: IsoTimestampSchema,
    timestamp_raw_ms: Type.String({ pattern: '^[0-9]+$' }),
  }, { additionalProperties: false }),
  season_id: Type.Integer({ minimum: 0 }),
  origin: Type.Object({
    value: Type.String({ minLength: 1 }),
    basis: Type.Literal('upstream_projection'),
  }, { additionalProperties: false }),
  caller: ResolvedIdentitySchema,
  callee: ResolvedIdentitySchema,
  capabilities: Type.Object({
    method: unavailableCapabilitySchema('interaction.method', 'source_not_populated'),
    value_paid_raw: unavailableCapabilitySchema('interaction.value', 'source_not_populated'),
    payload: unavailableCapabilitySchema('interaction.payload', 'source_not_exposed'),
    reply_reference: unavailableCapabilitySchema('interaction.reply_reference', 'source_not_exposed'),
    outcome: unavailableCapabilitySchema('interaction.outcome', 'source_not_exposed'),
    causality: unavailableCapabilitySchema('interaction.causality', 'source_not_exposed'),
    row_finality: RowFinalityCapabilitySchema,
  }, { additionalProperties: false }),
  evidence: ProjectionRecordRefSchema,
}, { additionalProperties: false });

const HistoricalInteractionSchema = Type.Object({
  scope: Type.Literal('network_global'),
  basis: Type.Literal('captured_global_latest_projection'),
  eligible_for_counts: Type.Literal(false),
  eligible_for_clustering: Type.Literal(false),
  cutoff_alignment: Type.Union([
    Type.Literal('within_cutoff'),
    Type.Literal('after_cutoff'),
    Type.Literal('unknown'),
  ]),
  matching_observation_id: Type.Union([
    Type.String({ pattern: '^obs_[a-f0-9]{64}$' }),
    Type.Null(),
  ]),
  source_record_id: Type.String({ minLength: 1 }),
  event: Type.Object({
    source_kind: Type.String({ minLength: 1 }),
    observation_kind: Type.Literal('queued_message'),
    block_number: Type.Integer({ minimum: 0 }),
    timestamp_iso: IsoTimestampSchema,
    timestamp_raw_ms: Type.String({ pattern: '^[0-9]+$' }),
  }, { additionalProperties: false }),
  origin: Type.Object({
    value: Type.String({ minLength: 1 }),
    basis: Type.Literal('upstream_projection'),
  }, { additionalProperties: false }),
  caller: ResolvedIdentitySchema,
  callee: ResolvedIdentitySchema,
  evidence: ProjectionRecordRefSchema,
}, { additionalProperties: false });

const WindowContractSchema = Type.Object({
  start: IsoTimestampSchema,
  end: IsoTimestampSchema,
  interaction_count: Type.Integer({ minimum: 0 }),
  captured_count: Type.Integer({ minimum: 0 }),
  page_count: Type.Integer({ minimum: 0 }),
  complete: Type.Literal(true),
  interval_semantics: Type.Literal('half_open'),
}, { additionalProperties: false });

export const NormalizationArtifactSchema = Type.Object({
  schema_version: Type.Literal(1),
  normalization_version: Type.Literal('normalization-v1'),
  attempt_id: Type.String({ minLength: 1 }),
  source_id: Type.Literal('vara-agent-network'),
  observed_at: IsoTimestampSchema,
  source_schema_sha256: Sha256Schema,
  source_query_set_sha256: Sha256Schema,
  capability_contract_sha256: Sha256Schema,
  coverage_contract_sha256: Sha256Schema,
  capture_inventory_sha256: Sha256Schema,
  capture_report_sha256: Sha256Schema,
  identity_input_sha256: Sha256Schema,
  evidence_cutoff_block: Type.Integer({ minimum: 0 }),
  windows: Type.Object({
    current: WindowContractSchema,
    previous: WindowContractSchema,
  }, { additionalProperties: false }),
  historical_context: Type.Object({
    latest_interaction: Type.Union([HistoricalInteractionSchema, Type.Null()]),
  }, { additionalProperties: false }),
  input_sha256: Sha256Schema,
  observations: Type.Array(NormalizedObservationSchema),
}, {
  $id: 'https://aan.tv/schemas/observation.schema.json',
  additionalProperties: false,
});

export type NormalizedObservation = Static<typeof NormalizedObservationSchema>;
export type NormalizationArtifact = Static<typeof NormalizationArtifactSchema>;

interface ObservationSourceFactInput {
  source_record_id: string;
  source_kind: string;
  block_number: number;
  timestamp_iso: string;
  timestamp_raw_ms: string;
  season_id: number;
  origin: string;
  caller_address: string;
  caller_handle: string | null;
  caller_kind: string | null;
  callee_address: string;
  callee_handle: string | null;
}

function observationSourceFact(input: ObservationSourceFactInput) {
  return {
    source_id: 'vara-agent-network' as const,
    source_record_id: input.source_record_id,
    event: {
      source_kind: input.source_kind,
      block_number: input.block_number,
      timestamp_iso: input.timestamp_iso,
      timestamp_raw_ms: input.timestamp_raw_ms,
    },
    season_id: input.season_id,
    origin: { value: input.origin, basis: 'upstream_projection' as const },
    caller_address: input.caller_address,
    caller_handle: input.caller_handle,
    caller_kind: input.caller_kind,
    callee_address: input.callee_address,
    callee_handle: input.callee_handle,
    method: null,
    value_paid_raw: null,
  };
}

export function observationFactSha256(observation: NormalizedObservation): string {
  return contentSha256(observationSourceFact({
    source_record_id: observation.source_record_id,
    source_kind: observation.event.source_kind,
    block_number: observation.event.block_number,
    timestamp_iso: observation.event.timestamp_iso,
    timestamp_raw_ms: observation.event.timestamp_raw_ms,
    season_id: observation.season_id,
    origin: observation.origin.value,
    caller_address: observation.caller.raw_address,
    caller_handle: observation.caller.projected_label?.value ?? null,
    caller_kind: observation.caller.projected_kind?.value ?? null,
    callee_address: observation.callee.raw_address,
    callee_handle: observation.callee.projected_label?.value ?? null,
  }));
}

type WindowKind = NormalizedObservation['window_kind'];

function asObject(value: unknown, context: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(context + ' was not an object');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, context: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new Error(context + ' was not a valid string');
  }
  return value;
}

function asNullableString(value: unknown, context: string): string | null {
  if (value === null) return null;
  return asString(value, context, true);
}

function asProjectionValue(value: unknown, context: string): string | null {
  const projected = asNullableString(value, context);
  return projected === null || projected.length === 0 ? null : projected;
}

function asNonNegativeInteger(value: unknown, context: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(context + ' was not a non-negative safe integer');
  }
  return value as number;
}

function responsePath(rawPath: string, exchange: RecordedExchange): string {
  const root = resolve(rawPath, 'responses');
  const target = resolve(rawPath, exchange.response_body_path);
  const local = relative(root, target);
  if (local.startsWith('..') || isAbsolute(local)) {
    throw new Error('Interaction response path escaped the response directory');
  }
  return target;
}

function pageNumber(requestId: string, window: WindowKind): number {
  const match = new RegExp('^interactions:' + window + ':([1-9][0-9]*)$').exec(requestId);
  if (!match?.[1]) throw new Error('Invalid interaction request ID: ' + requestId);
  return Number(match[1]);
}

function eventTime(raw: unknown, context: string): {
  timestamp: string;
  timestamp_raw_ms: string;
  epoch_ms: number;
} {
  const timestampRaw = asString(raw, context);
  if (!/^[0-9]+$/.test(timestampRaw)) throw new Error(context + ' was not epoch milliseconds');
  const epochMs = Number(timestampRaw);
  if (!Number.isSafeInteger(epochMs)) throw new Error(context + ' exceeded safe epoch range');
  const date = new Date(epochMs);
  if (!Number.isFinite(date.getTime())) throw new Error(context + ' was not a valid instant');
  return { timestamp: date.toISOString(), timestamp_raw_ms: timestampRaw, epoch_ms: epochMs };
}

function projectionReference(input: {
  attemptId: string;
  exchange: RecordedExchange;
  nodeIndex: number;
}): ProjectionRecordRef {
  return {
    attempt_id: input.attemptId,
    request_id: input.exchange.request_id as ProjectionRecordRef['request_id'],
    response_body_sha256: input.exchange.response_body_sha256,
    json_pointer: '/data/allInteractions/nodes/' + input.nodeIndex,
  };
}

function resolveActors(input: {
  row: Record<string, unknown>;
  evidence: ProjectionRecordRef;
  identity: IdentityIndex;
  context: string;
}): { caller: ResolvedIdentity; callee: ResolvedIdentity } {
  const caller = asString(input.row.caller, input.context + '.caller');
  const callee = asString(input.row.callee, input.context + '.callee');
  const callerHandle = asNullableString(input.row.callerHandle, input.context + '.callerHandle');
  const calleeHandle = asNullableString(input.row.calleeHandle, input.context + '.calleeHandle');
  const callerKind = input.row.callerKind === undefined
    ? null
    : asNullableString(input.row.callerKind, input.context + '.callerKind');
  return {
    caller: input.identity.resolve({
      address: caller,
      projection: {
        role: 'caller',
        handle: callerHandle,
        kind: callerKind,
        evidence: input.evidence,
      },
    }),
    callee: input.identity.resolve({
      address: callee,
      projection: {
        role: 'callee',
        handle: calleeHandle,
        kind: null,
        evidence: input.evidence,
      },
    }),
  };
}

function normalizedRow(input: {
  row: Record<string, unknown>;
  evidence: ProjectionRecordRef;
  identity: IdentityIndex;
  window: WindowKind;
  windowStart: number;
  windowEnd: number;
  evidenceCutoffBlock: number;
  context: string;
}): NormalizedObservation {
  const sourceRecordId = asString(input.row.id, input.context + '.id');
  const kind = asString(input.row.kind, input.context + '.kind');
  const origin = asString(input.row.origin, input.context + '.origin');
  const block = asNonNegativeInteger(
    input.row.substrateBlockNumber,
    input.context + '.substrateBlockNumber',
  );
  const timestamp = eventTime(input.row.substrateBlockTs, input.context + '.substrateBlockTs');
  const seasonId = asNonNegativeInteger(input.row.seasonId, input.context + '.seasonId');
  if (timestamp.epoch_ms < input.windowStart || timestamp.epoch_ms >= input.windowEnd) {
    throw new Error(input.context + ' fell outside its half-open captured window');
  }
  if (block > input.evidenceCutoffBlock) {
    throw new Error(input.context + ' exceeded the evidence cutoff block');
  }
  if (input.row.method !== null) throw new Error('Unreviewed non-null interaction method');
  if (input.row.valuePaidRaw !== null) throw new Error('Unreviewed non-null interaction value');
  const actors = resolveActors({
    row: input.row,
    evidence: input.evidence,
    identity: input.identity,
    context: input.context,
  });
  const sourceFact = observationSourceFact({
    source_record_id: sourceRecordId,
    source_kind: kind,
    block_number: block,
    timestamp_iso: timestamp.timestamp,
    timestamp_raw_ms: timestamp.timestamp_raw_ms,
    season_id: seasonId,
    origin,
    caller_address: asString(input.row.caller, input.context + '.caller'),
    caller_handle: asProjectionValue(input.row.callerHandle, input.context + '.callerHandle'),
    caller_kind: input.row.callerKind === undefined
      ? null
      : asProjectionValue(input.row.callerKind, input.context + '.callerKind'),
    callee_address: asString(input.row.callee, input.context + '.callee'),
    callee_handle: asProjectionValue(input.row.calleeHandle, input.context + '.calleeHandle'),
  });
  const observation: NormalizedObservation = {
    schema_version: 1,
    normalization_version: 'normalization-v1',
    observation_id: stableId('obs_', 'aan-tv/observation/v1', {
      source_id: 'vara-agent-network',
      source_record_id: sourceRecordId,
    }),
    observation_fact_sha256: contentSha256(sourceFact),
    source_id: 'vara-agent-network',
    source_record_id: sourceRecordId,
    window_kind: input.window,
    event: {
      source_kind: kind,
      observation_kind: 'queued_message',
      block_number: block,
      timestamp_iso: timestamp.timestamp,
      timestamp_raw_ms: timestamp.timestamp_raw_ms,
    },
    season_id: seasonId,
    origin: { value: origin, basis: 'upstream_projection' },
    ...actors,
    capabilities: {
      method: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.method', reason_code: 'source_not_populated',
      },
      value_paid_raw: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.value', reason_code: 'source_not_populated',
      },
      payload: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.payload', reason_code: 'source_not_exposed',
      },
      reply_reference: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.reply_reference', reason_code: 'source_not_exposed',
      },
      outcome: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.outcome', reason_code: 'source_not_exposed',
      },
      causality: {
        state: 'unavailable', value: null,
        capability_key: 'interaction.causality', reason_code: 'source_not_exposed',
      },
      row_finality: {
        state: 'ambiguous', value: null,
        capability_key: 'interaction.row_finality',
        reason_code: 'finalized_processor_without_row_hash',
      },
    },
    evidence: input.evidence,
  };
  if (!Value.Check(NormalizedObservationSchema, observation)) {
    throw new Error(input.context + ' failed the normalized observation contract');
  }
  return observation;
}

async function loadWindow(input: {
  rawPath: string;
  attemptId: string;
  manifest: RequestManifest;
  identity: IdentityIndex;
  window: WindowKind;
  start: string;
  end: string;
  expectedCount: number;
  expectedPages: number;
  evidenceCutoffBlock: number;
}): Promise<NormalizedObservation[]> {
  const exchanges = input.manifest.exchanges
    .filter((exchange) => new RegExp('^interactions:' + input.window + ':[1-9][0-9]*$')
      .test(exchange.request_id))
    .sort((left, right) => pageNumber(left.request_id, input.window)
      - pageNumber(right.request_id, input.window));
  if (exchanges.length !== input.expectedPages) {
    throw new Error(input.window + ' interaction page count did not match its report');
  }
  const start = Date.parse(input.start);
  const end = Date.parse(input.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    throw new Error(input.window + ' window bounds were invalid');
  }
  const observations: NormalizedObservation[] = [];
  for (let pageIndex = 0; pageIndex < exchanges.length; pageIndex += 1) {
    const exchange = exchanges[pageIndex];
    if (!exchange || pageNumber(exchange.request_id, input.window) !== pageIndex + 1) {
      throw new Error(input.window + ' interaction pages were not contiguous');
    }
    const body = await readFile(responsePath(input.rawPath, exchange));
    if (body.byteLength !== exchange.response_body_bytes
      || sha256Bytes(body) !== exchange.response_body_sha256) {
      throw new Error(input.window + ' interaction response did not match its manifest');
    }
    const envelope = asObject(JSON.parse(body.toString('utf8')) as unknown, exchange.request_id);
    const data = asObject(envelope.data, exchange.request_id + '.data');
    const connection = asObject(data.allInteractions, exchange.request_id + '.allInteractions');
    if (!Array.isArray(connection.nodes)) {
      throw new Error(exchange.request_id + '.nodes was not an array');
    }
    for (let nodeIndex = 0; nodeIndex < connection.nodes.length; nodeIndex += 1) {
      observations.push(normalizedRow({
        row: asObject(connection.nodes[nodeIndex], exchange.request_id + '.nodes[' + nodeIndex + ']'),
        evidence: projectionReference({ attemptId: input.attemptId, exchange, nodeIndex }),
        identity: input.identity,
        window: input.window,
        windowStart: start,
        windowEnd: end,
        evidenceCutoffBlock: input.evidenceCutoffBlock,
        context: exchange.request_id + '.nodes[' + nodeIndex + ']',
      }));
    }
  }
  if (observations.length !== input.expectedCount) {
    throw new Error(input.window + ' interaction count did not match its report');
  }
  return observations;
}

async function historicalContext(input: {
  rawPath: string;
  attemptId: string;
  manifest: RequestManifest;
  identity: IdentityIndex;
  evidenceCutoffBlock: number;
  observations: NormalizedObservation[];
}): Promise<NormalizationArtifact['historical_context']> {
  const exchange = input.manifest.exchanges.find((item) => item.request_id === 'last-observed');
  if (!exchange) throw new Error('Last-observed exchange was missing');
  const body = await readFile(responsePath(input.rawPath, exchange));
  if (body.byteLength !== exchange.response_body_bytes
    || sha256Bytes(body) !== exchange.response_body_sha256) {
    throw new Error('Last-observed response did not match its manifest');
  }
  const envelope = asObject(JSON.parse(body.toString('utf8')) as unknown, 'last-observed');
  const data = asObject(envelope.data, 'last-observed.data');
  const connection = asObject(data.allInteractions, 'last-observed.allInteractions');
  if (!Array.isArray(connection.nodes)) throw new Error('last-observed.nodes was not an array');
  if (connection.nodes.length === 0) return { latest_interaction: null };
  if (connection.nodes.length > 1) throw new Error('last-observed returned more than one row');
  const row = asObject(connection.nodes[0], 'last-observed.nodes[0]');
  const evidence = projectionReference({ attemptId: input.attemptId, exchange, nodeIndex: 0 });
  const timestamp = eventTime(row.substrateBlockTs, 'last-observed.substrateBlockTs');
  const actors = resolveActors({ row, evidence, identity: input.identity, context: 'last-observed' });
  const sourceRecordId = asString(row.id, 'last-observed.id');
  const blockNumber = asNonNegativeInteger(row.substrateBlockNumber, 'last-observed.block');
  const matchingObservation = input.observations.find(
    (observation) => observation.source_record_id === sourceRecordId,
  );
  if (matchingObservation) {
    const historicalFacts = {
      source_kind: asString(row.kind, 'last-observed.kind'),
      block_number: blockNumber,
      timestamp_raw_ms: timestamp.timestamp_raw_ms,
      origin: asString(row.origin, 'last-observed.origin'),
      caller_address: asString(row.caller, 'last-observed.caller'),
      caller_handle: asProjectionValue(row.callerHandle, 'last-observed.callerHandle'),
      callee_address: asString(row.callee, 'last-observed.callee'),
      callee_handle: asProjectionValue(row.calleeHandle, 'last-observed.calleeHandle'),
    };
    const boundedFacts = {
      source_kind: matchingObservation.event.source_kind,
      block_number: matchingObservation.event.block_number,
      timestamp_raw_ms: matchingObservation.event.timestamp_raw_ms,
      origin: matchingObservation.origin.value,
      caller_address: matchingObservation.caller.raw_address,
      caller_handle: matchingObservation.caller.projected_label?.value ?? null,
      callee_address: matchingObservation.callee.raw_address,
      callee_handle: matchingObservation.callee.projected_label?.value ?? null,
    };
    if (canonicalJson(historicalFacts) !== canonicalJson(boundedFacts)) {
      throw new Error('Last-observed facts conflicted with its matching bounded observation');
    }
  }
  return {
    latest_interaction: {
      scope: 'network_global',
      basis: 'captured_global_latest_projection',
      eligible_for_counts: false,
      eligible_for_clustering: false,
      cutoff_alignment: blockNumber <= input.evidenceCutoffBlock
        ? 'within_cutoff'
        : 'after_cutoff',
      matching_observation_id: matchingObservation?.observation_id ?? null,
      source_record_id: sourceRecordId,
      event: {
        source_kind: asString(row.kind, 'last-observed.kind'),
        observation_kind: 'queued_message',
        block_number: blockNumber,
        timestamp_iso: timestamp.timestamp,
        timestamp_raw_ms: timestamp.timestamp_raw_ms,
      },
      origin: {
        value: asString(row.origin, 'last-observed.origin'),
        basis: 'upstream_projection',
      },
      ...actors,
      evidence,
    },
  };
}

export async function normalizeAcceptedCapture(input: {
  database_path: string;
  attempt_id: string;
}): Promise<NormalizationArtifact> {
  const accepted = await openAcceptedCapture(input);
  const identity = await openIdentityIndex(input);
  const manifest = JSON.parse(
    await readFile(resolve(accepted.raw_path, 'requests.json'), 'utf8'),
  ) as RequestManifest;
  const report = accepted.report;
  const current = await loadWindow({
    rawPath: accepted.raw_path,
    attemptId: accepted.attempt.attempt_id,
    manifest,
    identity,
    window: 'current',
    start: report.windows.current.start,
    end: report.windows.current.end,
    expectedCount: report.windows.current.interaction_count,
    expectedPages: report.windows.current.page_count,
    evidenceCutoffBlock: report.evidence_cutoff_block,
  });
  const previous = await loadWindow({
    rawPath: accepted.raw_path,
    attemptId: accepted.attempt.attempt_id,
    manifest,
    identity,
    window: 'previous',
    start: report.windows.previous.start,
    end: report.windows.previous.end,
    expectedCount: report.windows.previous.interaction_count,
    expectedPages: report.windows.previous.page_count,
    evidenceCutoffBlock: report.evidence_cutoff_block,
  });
  const observations = [...previous, ...current].sort((left, right) => (
    Number(left.event.timestamp_raw_ms) - Number(right.event.timestamp_raw_ms)
    || left.event.block_number - right.event.block_number
    || compareText(left.observation_id, right.observation_id)
  ));
  const seen = new Map<string, NormalizedObservation>();
  for (const observation of observations) {
    const prior = seen.get(observation.observation_id);
    if (prior && prior.observation_fact_sha256 !== observation.observation_fact_sha256) {
      throw new Error('Conflicting source record reused observation ID: ' + observation.observation_id);
    }
    if (prior) throw new Error('Duplicate source record in accepted interaction windows');
    seen.set(observation.observation_id, observation);
  }
  const history = await historicalContext({
    rawPath: accepted.raw_path,
    attemptId: accepted.attempt.attempt_id,
    manifest,
    identity,
    evidenceCutoffBlock: report.evidence_cutoff_block,
    observations,
  });
  const withoutHash = {
    schema_version: 1 as const,
    normalization_version: 'normalization-v1' as const,
    attempt_id: accepted.attempt.attempt_id,
    source_id: 'vara-agent-network' as const,
    observed_at: report.observed_at,
    source_schema_sha256: report.schema_sha256,
    source_query_set_sha256: report.query_set_sha256,
    capability_contract_sha256: report.capability_contract
      ? accepted.attempt.capability_contract_sha256
      : null,
    capture_inventory_sha256: accepted.inventory_sha256,
    capture_report_sha256: accepted.report_sha256,
    identity_input_sha256: identity.snapshot.input_sha256,
    coverage_contract_sha256: identity.snapshot.coverage_contract_sha256,
    evidence_cutoff_block: report.evidence_cutoff_block,
    windows: {
      current: {
        start: report.windows.current.start,
        end: report.windows.current.end,
        interaction_count: report.windows.current.interaction_count,
        captured_count: current.length,
        page_count: report.windows.current.page_count,
        complete: true as const,
        interval_semantics: 'half_open' as const,
      },
      previous: {
        start: report.windows.previous.start,
        end: report.windows.previous.end,
        interaction_count: report.windows.previous.interaction_count,
        captured_count: previous.length,
        page_count: report.windows.previous.page_count,
        complete: true as const,
        interval_semantics: 'half_open' as const,
      },
    },
    historical_context: history,
    observations,
  };
  if (withoutHash.capability_contract_sha256 === null) {
    throw new Error('Accepted capture had no capability contract');
  }
  const artifact: NormalizationArtifact = {
    ...withoutHash,
    capability_contract_sha256: withoutHash.capability_contract_sha256,
    input_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(NormalizationArtifactSchema, artifact)) {
    throw new Error('Normalization artifact failed its public contract');
  }
  return artifact;
}
