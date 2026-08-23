import type Database from 'better-sqlite3';
import { Value } from '@sinclair/typebox/value';

import { openEvidenceWriter } from '../evidence/database.js';
import {
  NormalizationArtifactSchema,
  normalizeAcceptedCapture,
  observationFactSha256,
  type NormalizationArtifact,
  type NormalizedObservation,
} from '../evidence/normalize.js';
import { buildTraceArtifact } from './builder.js';
import { canonicalJson, contentSha256, stableId } from './stable-id.js';
import {
  TraceArtifactSchema,
  type Trace,
  type TraceArtifact,
  type TraceEdge,
  type TraceNode,
} from './types.js';

export interface TracePersistenceReport {
  reused: boolean;
  attempt_id: string;
  normalization_input_sha256: string;
  semantic_sha256: string;
  observation_count: number;
  trace_count: number;
  node_count: number;
  edge_count: number;
  context_cluster_count: number;
}

export interface TraceBuildResult {
  normalization: NormalizationArtifact;
  trace_artifact: TraceArtifact;
  persistence: TracePersistenceReport;
}

function requireAcceptedAttempt(database: Database.Database, attemptId: string): void {
  const row = database.prepare(
    'select source_id, disposition from source_attempts where attempt_id = ?',
  ).get(attemptId) as { source_id: string; disposition: string } | undefined;
  if (!row) throw new Error('Trace attempt was not found: ' + attemptId);
  if (row.source_id !== 'vara-agent-network' || row.disposition !== 'captured') {
    throw new Error('Trace derivation requires an accepted vara-agent-network capture');
  }
}

function persistObservation(
  database: Database.Database,
  attemptId: string,
  normalization: NormalizationArtifact,
  observation: NormalizedObservation,
): void {
  const recordJson = canonicalJson(observation);
  const result = database.prepare([
    'insert into normalized_observations (',
    'attempt_id, observation_id, observation_fact_sha256, normalization_input_sha256,',
    'normalization_version, source_id, source_record_id, window_kind,',
    'event_block_number, event_timestamp, record_json',
    ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    'on conflict (attempt_id, observation_id) do nothing',
  ].join(' ')).run(
    attemptId,
    observation.observation_id,
    observation.observation_fact_sha256,
    normalization.input_sha256,
    observation.normalization_version,
    observation.source_id,
    observation.source_record_id,
    observation.window_kind,
    observation.event.block_number,
    observation.event.timestamp_iso,
    recordJson,
  );
  if (result.changes === 1) return;
  const existing = database.prepare([
    'select observation_fact_sha256, normalization_input_sha256, normalization_version,',
    'source_id, source_record_id, window_kind, event_block_number, event_timestamp, record_json',
    'from normalized_observations where attempt_id = ? and observation_id = ?',
  ].join(' ')).get(attemptId, observation.observation_id) as Record<string, unknown> | undefined;
  const expected = {
    observation_fact_sha256: observation.observation_fact_sha256,
    normalization_input_sha256: normalization.input_sha256,
    normalization_version: observation.normalization_version,
    source_id: observation.source_id,
    source_record_id: observation.source_record_id,
    window_kind: observation.window_kind,
    event_block_number: observation.event.block_number,
    event_timestamp: observation.event.timestamp_iso,
    record_json: recordJson,
  };
  if (!existing || canonicalJson(existing) !== canonicalJson(expected)) {
    throw new Error('Persisted observation conflicts with normalized input: '
      + observation.observation_id);
  }
}

function insertTrace(
  database: Database.Database,
  attemptId: string,
  artifact: TraceArtifact,
  trace: Trace,
): void {
  database.prepare([
    'insert into traces (',
    'attempt_id, semantic_sha256, trace_id, trace_sha256, trace_kind,',
    'window_kind, observation_count, trace_json',
    ') values (?, ?, ?, ?, ?, ?, ?, ?)',
  ].join(' ')).run(
    attemptId,
    artifact.semantic_sha256,
    trace.trace_id,
    trace.trace_sha256,
    trace.kind,
    trace.window_kind,
    trace.observation_count,
    canonicalJson(trace),
  );
  for (const node of trace.nodes) insertNode(database, attemptId, artifact, trace, node);
  for (const edge of trace.edges) insertEdge(database, attemptId, artifact, trace, edge);
  if (trace.kind === 'context_cluster') {
    database.prepare([
      'insert into context_clusters (',
      'attempt_id, semantic_sha256, trace_id, context_method_json, member_observation_ids_json',
      ') values (?, ?, ?, ?, ?)',
    ].join(' ')).run(
      attemptId,
      artifact.semantic_sha256,
      trace.trace_id,
      canonicalJson(trace.context_method),
      canonicalJson(trace.observation_ids),
    );
  }
}

function insertNode(
  database: Database.Database,
  attemptId: string,
  artifact: TraceArtifact,
  trace: Trace,
  node: TraceNode,
): void {
  database.prepare([
    'insert into trace_nodes (',
    'attempt_id, semantic_sha256, trace_id, node_id, node_kind, observation_id, node_json',
    ') values (?, ?, ?, ?, ?, ?, ?)',
  ].join(' ')).run(
    attemptId,
    artifact.semantic_sha256,
    trace.trace_id,
    node.node_id,
    node.node_kind,
    node.node_kind === 'message_observation' ? node.observation_id : null,
    canonicalJson(node),
  );
}

function insertEdge(
  database: Database.Database,
  attemptId: string,
  artifact: TraceArtifact,
  trace: Trace,
  edge: TraceEdge,
): void {
  database.prepare([
    'insert into trace_edges (',
    'attempt_id, semantic_sha256, trace_id, edge_id, edge_class, observation_id, edge_json',
    ') values (?, ?, ?, ?, ?, ?, ?)',
  ].join(' ')).run(
    attemptId,
    artifact.semantic_sha256,
    trace.trace_id,
    edge.edge_id,
    edge.edge_class,
    'observation_id' in edge ? edge.observation_id : null,
    canonicalJson(edge),
  );
}

function verifyPersistedRun(
  database: Database.Database,
  attemptId: string,
  artifact: TraceArtifact,
): void {
  const run = database.prepare([
    'select normalization_input_sha256, trace_method_version, artifact_json',
    'from trace_runs where attempt_id = ? and semantic_sha256 = ?',
  ].join(' ')).get(attemptId, artifact.semantic_sha256) as {
    normalization_input_sha256: string;
    trace_method_version: string;
    artifact_json: string;
  } | undefined;
  if (!run
    || run.normalization_input_sha256 !== artifact.normalization_input_sha256
    || run.trace_method_version !== artifact.trace_method_version
    || run.artifact_json !== canonicalJson(artifact)) {
    throw new Error('Persisted trace run conflicts with the derived artifact');
  }
  const expectedTraces = artifact.traces.map((trace) => ({
    id: trace.trace_id,
    trace_sha256: trace.trace_sha256,
    trace_kind: trace.kind,
    window_kind: trace.window_kind,
    observation_count: trace.observation_count,
    json: canonicalJson(trace),
  })).sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const expectedNodes = artifact.traces.flatMap((trace) => trace.nodes.map((node) => ({
    id: trace.trace_id + ':' + node.node_id,
    node_kind: node.node_kind,
    observation_id: node.node_kind === 'message_observation' ? node.observation_id : null,
    json: canonicalJson(node),
  }))).sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const expectedEdges = artifact.traces.flatMap((trace) => trace.edges.map((edge) => ({
    id: trace.trace_id + ':' + edge.edge_id,
    edge_class: edge.edge_class,
    observation_id: 'observation_id' in edge ? edge.observation_id : null,
    json: canonicalJson(edge),
  }))).sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const actualTraces = database.prepare([
    'select trace_id as id, trace_sha256, trace_kind, window_kind,',
    'observation_count, trace_json as json from traces',
    'where attempt_id = ? and semantic_sha256 = ? order by trace_id',
  ].join(' ')).all(attemptId, artifact.semantic_sha256) as typeof expectedTraces;
  const actualNodes = database.prepare([
    "select trace_id || ':' || node_id as id, node_kind, observation_id,",
    'node_json as json from trace_nodes',
    'where attempt_id = ? and semantic_sha256 = ? order by trace_id, node_id',
  ].join(' ')).all(attemptId, artifact.semantic_sha256) as typeof expectedNodes;
  const actualEdges = database.prepare([
    "select trace_id || ':' || edge_id as id, edge_class, observation_id,",
    'edge_json as json from trace_edges',
    'where attempt_id = ? and semantic_sha256 = ? order by trace_id, edge_id',
  ].join(' ')).all(attemptId, artifact.semantic_sha256) as typeof expectedEdges;
  const expectedClusters = artifact.traces
    .filter((trace) => trace.kind === 'context_cluster')
    .map((trace) => ({
      id: trace.trace_id,
      context_method_json: canonicalJson(trace.context_method),
      member_observation_ids_json: canonicalJson(trace.observation_ids),
    }))
    .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  const actualClusters = database.prepare([
    'select trace_id as id, context_method_json, member_observation_ids_json',
    'from context_clusters where attempt_id = ? and semantic_sha256 = ? order by trace_id',
  ].join(' ')).all(attemptId, artifact.semantic_sha256) as typeof expectedClusters;
  if (canonicalJson(actualTraces) !== canonicalJson(expectedTraces)
    || canonicalJson(actualNodes) !== canonicalJson(expectedNodes)
    || canonicalJson(actualEdges) !== canonicalJson(expectedEdges)
    || canonicalJson(actualClusters) !== canonicalJson(expectedClusters)) {
    throw new Error('Persisted trace graph rows conflict with the derived artifact');
  }
}

function report(
  reused: boolean,
  attemptId: string,
  normalization: NormalizationArtifact,
  artifact: TraceArtifact,
): TracePersistenceReport {
  return {
    reused,
    attempt_id: attemptId,
    normalization_input_sha256: normalization.input_sha256,
    semantic_sha256: artifact.semantic_sha256,
    observation_count: normalization.observations.length,
    trace_count: artifact.traces.length,
    node_count: artifact.traces.reduce((count, trace) => count + trace.nodes.length, 0),
    edge_count: artifact.traces.reduce((count, trace) => count + trace.edges.length, 0),
    context_cluster_count: artifact.traces.filter((trace) => trace.kind === 'context_cluster').length,
  };
}

function validateDerivedArtifacts(
  normalization: NormalizationArtifact,
  traceArtifact: TraceArtifact,
): void {
  if (!Value.Check(NormalizationArtifactSchema, normalization)) {
    throw new Error('Persistence input failed the normalization contract');
  }
  if (!Value.Check(TraceArtifactSchema, traceArtifact)) {
    throw new Error('Persistence input failed the trace artifact contract');
  }
  const { input_sha256: inputSha256, ...normalizationBody } = normalization;
  if (contentSha256(normalizationBody) !== inputSha256) {
    throw new Error('Normalization input hash did not match its canonical content');
  }
  for (const observation of normalization.observations) {
    const expectedId = stableId('obs_', 'aan-tv/observation/v1', {
      source_id: observation.source_id,
      source_record_id: observation.source_record_id,
    });
    if (observation.observation_id !== expectedId
      || observation.observation_fact_sha256 !== observationFactSha256(observation)) {
      throw new Error('Normalized observation identity or fact hash was invalid');
    }
  }
  const rebuilt = buildTraceArtifact(normalization);
  if (canonicalJson(rebuilt) !== canonicalJson(traceArtifact)) {
    throw new Error('Trace artifact did not match deterministic reconstruction');
  }
}

async function persistTraceArtifacts(input: {
  database_path: string;
  attempt_id: string;
  normalization: NormalizationArtifact;
  trace_artifact: TraceArtifact;
}): Promise<TracePersistenceReport> {
  validateDerivedArtifacts(input.normalization, input.trace_artifact);
  if (input.normalization.attempt_id !== input.attempt_id) {
    throw new Error('Normalization attempt does not match persistence target');
  }
  if (input.trace_artifact.normalization_input_sha256 !== input.normalization.input_sha256
    || input.trace_artifact.capability_contract_sha256
      !== input.normalization.capability_contract_sha256
    || input.trace_artifact.coverage_contract_sha256
      !== input.normalization.coverage_contract_sha256) {
    throw new Error('Trace artifact anchors do not match normalized input');
  }
  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    return database.transaction(() => {
      requireAcceptedAttempt(database, input.attempt_id);
      for (const observation of input.normalization.observations) {
        persistObservation(database, input.attempt_id, input.normalization, observation);
      }
      const observationCount = database.prepare(
        'select count(*) as count from normalized_observations where attempt_id = ?',
      ).get(input.attempt_id) as { count: number };
      if (observationCount.count !== input.normalization.observations.length) {
        throw new Error('Persisted observation set conflicts with normalized input');
      }
      const existing = database.prepare([
        'select semantic_sha256 from trace_runs',
        'where attempt_id = ? and normalization_input_sha256 = ? and trace_method_version = ?',
      ].join(' ')).get(
        input.attempt_id,
        input.trace_artifact.normalization_input_sha256,
        input.trace_artifact.trace_method_version,
      ) as { semantic_sha256: string } | undefined;
      if (existing) {
        if (existing.semantic_sha256 !== input.trace_artifact.semantic_sha256) {
          throw new Error('Trace method replay produced a conflicting semantic hash');
        }
        verifyPersistedRun(database, input.attempt_id, input.trace_artifact);
        return report(true, input.attempt_id, input.normalization, input.trace_artifact);
      }
      database.prepare([
        'insert into trace_runs (',
        'attempt_id, semantic_sha256, normalization_input_sha256, trace_method_version, artifact_json',
        ') values (?, ?, ?, ?, ?)',
      ].join(' ')).run(
        input.attempt_id,
        input.trace_artifact.semantic_sha256,
        input.trace_artifact.normalization_input_sha256,
        input.trace_artifact.trace_method_version,
        canonicalJson(input.trace_artifact),
      );
      for (const trace of input.trace_artifact.traces) {
        insertTrace(database, input.attempt_id, input.trace_artifact, trace);
      }
      verifyPersistedRun(database, input.attempt_id, input.trace_artifact);
      return report(false, input.attempt_id, input.normalization, input.trace_artifact);
    }).immediate();
  } finally {
    database.close();
  }
}

export async function deriveAndPersistTraces(input: {
  database_path: string;
  attempt_id: string;
}): Promise<TraceBuildResult> {
  const normalization = await normalizeAcceptedCapture(input);
  const traceArtifact = buildTraceArtifact(normalization);
  const persistence = await persistTraceArtifacts({
    ...input,
    normalization,
    trace_artifact: traceArtifact,
  });
  return { normalization, trace_artifact: traceArtifact, persistence };
}
