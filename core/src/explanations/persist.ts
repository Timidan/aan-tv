import type Database from 'better-sqlite3';
import { Value } from '@sinclair/typebox/value';

import { canonicalJson, compareText } from '../evidence/canonical.js';
import { openEvidenceReader, openEvidenceWriter } from '../evidence/database.js';
import { deriveAndPersistObservations } from '../observations/derive.js';
import {
  ObservationArtifactSchema,
  type ObservationArtifact,
} from '../observations/types.js';
import { deriveAndPersistTraces } from '../traces/index.js';
import { buildExplanationArtifact } from './derive.js';
import type { Explanation, ExplanationArtifact } from './types.js';
import { validateExplanationArtifact } from './validator.js';

export interface ExplanationPersistenceReport {
  reused: boolean;
  attempt_id: string;
  explanation_input_sha256: string;
  semantic_sha256: string;
  explanation_count: number;
  trace_explanation_count: number;
  network_window_explanation_count: number;
  claim_count: number;
  sentence_count: number;
}

export interface ExplanationDerivationResult {
  artifact: ExplanationArtifact;
  persistence: ExplanationPersistenceReport;
}

interface PersistedObservationRow {
  semantic_sha256: string;
  observation_input_sha256: string;
  normalization_input_sha256: string;
  capability_contract_sha256: string;
  coverage_contract_sha256: string;
  observation_method_version: string;
  method_config_sha256: string;
  cutoff_at: string;
  artifact_json: string;
}

async function readObservationBoundary(input: {
  database_path: string;
  attempt_id: string;
}): Promise<{ artifact: ObservationArtifact; cutoff_at: string }> {
  const reader = await openEvidenceReader(input.database_path);
  try {
    const observationTable = reader.prepare([
      "select 1 as present from sqlite_master where type = 'table'",
      "and name = 'observation_runs'",
    ].join(' ')).get() as { present: number } | undefined;
    if (!observationTable) {
      throw new Error('Explanation derivation requires a persisted observation run');
    }
    const rows = reader.prepare([
        'select semantic_sha256, observation_input_sha256, normalization_input_sha256,',
        'capability_contract_sha256, coverage_contract_sha256, observation_method_version,',
        'method_config_sha256, cutoff_at, artifact_json',
        'from observation_runs where attempt_id = ? order by semantic_sha256',
      ].join(' ')).all(input.attempt_id) as PersistedObservationRow[];
      if (rows.length === 0) {
        throw new Error('Explanation derivation requires a persisted observation run');
      }
      if (rows.length !== 1) {
        throw new Error('Explanation derivation found multiple observation boundaries');
      }
      const row = rows[0]!;
      let parsed: unknown;
      try {
        parsed = JSON.parse(row.artifact_json) as unknown;
      } catch (error) {
        throw new Error('Persisted observation artifact was not valid JSON', { cause: error });
      }
      if (!Value.Check(ObservationArtifactSchema, parsed)) {
        throw new Error('Persisted observation artifact failed its public contract');
      }
      const artifact = parsed as ObservationArtifact;
      const expected = {
        semantic_sha256: artifact.semantic_sha256,
        observation_input_sha256: artifact.observation_input_sha256,
        normalization_input_sha256: artifact.signals.normalization_input_sha256,
        capability_contract_sha256: artifact.signals.capability_contract_sha256,
        coverage_contract_sha256: artifact.signals.coverage_contract_sha256,
        observation_method_version: artifact.observation_method_version,
        method_config_sha256: artifact.signals.method_config_sha256,
        cutoff_at: artifact.signals.windows.current.end,
        artifact_json: canonicalJson(artifact),
      };
      if (canonicalJson(row) !== canonicalJson(expected)) {
        throw new Error('Persisted observation run conflicted with its canonical artifact');
      }
    return { artifact, cutoff_at: row.cutoff_at };
  } finally {
    reader.close();
  }
}

function requireAcceptedAttempt(database: Database.Database, attemptId: string): void {
  const row = database.prepare(
    'select source_id, disposition from source_attempts where attempt_id = ?',
  ).get(attemptId) as { source_id: string; disposition: string } | undefined;
  if (!row) throw new Error('Explanation attempt was not found: ' + attemptId);
  if (row.source_id !== 'vara-agent-network' || row.disposition !== 'captured') {
    throw new Error('Explanation derivation requires an accepted vara-agent-network capture');
  }
}

function expectedRunRow(artifact: ExplanationArtifact) {
  return {
    semantic_sha256: artifact.semantic_sha256,
    explanation_input_sha256: artifact.explanation_input_sha256,
    normalization_input_sha256: artifact.normalization_input_sha256,
    trace_semantic_sha256: artifact.trace_semantic_sha256,
    observation_semantic_sha256: artifact.observation_semantic_sha256,
    capability_contract_sha256: artifact.capability_contract_sha256,
    coverage_contract_sha256: artifact.coverage_contract_sha256,
    explanation_method_version: artifact.explanation_method_version,
    method_contract_sha256: artifact.method_config_sha256,
    artifact_json: canonicalJson(artifact),
  };
}

function subjectColumns(explanation: Explanation) {
  if (explanation.subject.kind === 'trace') {
    return {
      subject_kind: 'trace' as const,
      subject_id: explanation.subject.trace_id,
      trace_id: explanation.subject.trace_id,
      window_kind: explanation.subject.window_kind,
    };
  }
  return {
    subject_kind: 'network_window' as const,
    subject_id: explanation.subject.window_id,
    trace_id: null,
    window_kind: explanation.subject.window_kind,
  };
}

function expectedValueRows(artifact: ExplanationArtifact) {
  return artifact.explanations.map((explanation) => ({
    explanation_id: explanation.explanation_id,
    explanation_sha256: explanation.explanation_sha256,
    ...subjectColumns(explanation),
    explanation_json: canonicalJson(explanation),
  }));
}

function verifyPersistedRun(
  database: Database.Database,
  artifact: ExplanationArtifact,
): void {
  const run = database.prepare([
    'select semantic_sha256, explanation_input_sha256, normalization_input_sha256,',
    'trace_semantic_sha256, observation_semantic_sha256, capability_contract_sha256,',
    'coverage_contract_sha256, explanation_method_version, method_contract_sha256, artifact_json',
    'from explanation_runs where attempt_id = ? and semantic_sha256 = ?',
  ].join(' ')).get(
    artifact.attempt_id,
    artifact.semantic_sha256,
  ) as Record<string, unknown> | undefined;
  if (!run || canonicalJson(run) !== canonicalJson(expectedRunRow(artifact))) {
    throw new Error('Persisted explanation run conflicted with canonical artifact');
  }
  const rows = database.prepare([
    'select explanation_id, explanation_sha256, subject_kind, subject_id, trace_id,',
    'window_kind, explanation_json from explanation_values',
    'where attempt_id = ? and semantic_sha256 = ? order by explanation_id',
  ].join(' ')).all(
    artifact.attempt_id,
    artifact.semantic_sha256,
  ) as Record<string, unknown>[];
  const expected = expectedValueRows(artifact)
    .sort((left, right) => compareText(left.explanation_id, right.explanation_id));
  if (canonicalJson(rows) !== canonicalJson(expected)) {
    throw new Error('Persisted explanation value conflicted with canonical artifact');
  }
}

function sentenceCount(explanation: Explanation): number {
  return Object.values(explanation.views.normal_user.sections)
    .reduce((total, values) => total + values.length, 0)
    + Object.values(explanation.views.developer.sections)
      .reduce((total, values) => total + values.length, 0);
}

function persistenceReport(
  artifact: ExplanationArtifact,
  reused: boolean,
): ExplanationPersistenceReport {
  return {
    reused,
    attempt_id: artifact.attempt_id,
    explanation_input_sha256: artifact.explanation_input_sha256,
    semantic_sha256: artifact.semantic_sha256,
    explanation_count: artifact.explanations.length,
    trace_explanation_count: artifact.explanations
      .filter((explanation) => explanation.subject.kind === 'trace').length,
    network_window_explanation_count: artifact.explanations
      .filter((explanation) => explanation.subject.kind === 'network_window').length,
    claim_count: artifact.explanations
      .reduce((total, explanation) => total + explanation.claims.length, 0),
    sentence_count: artifact.explanations
      .reduce((total, explanation) => total + sentenceCount(explanation), 0),
  };
}

async function persistExplanationArtifact(input: {
  database_path: string;
  artifact: ExplanationArtifact;
}): Promise<ExplanationPersistenceReport> {
  validateExplanationArtifact(input.artifact);
  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    return database.transaction(() => {
      requireAcceptedAttempt(database, input.artifact.attempt_id);
      const existing = database.prepare([
        'select semantic_sha256 from explanation_runs',
        'where attempt_id = ? and explanation_input_sha256 = ?',
        'and explanation_method_version = ?',
      ].join(' ')).get(
        input.artifact.attempt_id,
        input.artifact.explanation_input_sha256,
        input.artifact.explanation_method_version,
      ) as { semantic_sha256: string } | undefined;
      if (existing) {
        if (existing.semantic_sha256 !== input.artifact.semantic_sha256) {
          throw new Error('Persisted explanation input resolved to conflicting output');
        }
        verifyPersistedRun(database, input.artifact);
        return persistenceReport(input.artifact, true);
      }
      const run = expectedRunRow(input.artifact);
      database.prepare([
        'insert into explanation_runs (',
        'attempt_id, semantic_sha256, explanation_input_sha256, normalization_input_sha256,',
        'trace_semantic_sha256, observation_semantic_sha256, capability_contract_sha256,',
        'coverage_contract_sha256, explanation_method_version, method_contract_sha256,',
        'artifact_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        input.artifact.attempt_id,
        run.semantic_sha256,
        run.explanation_input_sha256,
        run.normalization_input_sha256,
        run.trace_semantic_sha256,
        run.observation_semantic_sha256,
        run.capability_contract_sha256,
        run.coverage_contract_sha256,
        run.explanation_method_version,
        run.method_contract_sha256,
        run.artifact_json,
      );
      const insert = database.prepare([
        'insert into explanation_values (',
        'attempt_id, semantic_sha256, trace_semantic_sha256, explanation_id,',
        'explanation_sha256, subject_kind, subject_id, trace_id, window_kind, explanation_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' '));
      for (const value of expectedValueRows(input.artifact)) {
        insert.run(
          input.artifact.attempt_id,
          input.artifact.semantic_sha256,
          input.artifact.trace_semantic_sha256,
          value.explanation_id,
          value.explanation_sha256,
          value.subject_kind,
          value.subject_id,
          value.trace_id,
          value.window_kind,
          value.explanation_json,
        );
      }
      verifyPersistedRun(database, input.artifact);
      return persistenceReport(input.artifact, false);
    }).immediate();
  } finally {
    database.close();
  }
}

export async function deriveAndPersistExplanations(input: {
  database_path: string;
  attempt_id: string;
}): Promise<ExplanationDerivationResult> {
  const boundary = await readObservationBoundary(input);
  const traceResult = await deriveAndPersistTraces(input);
  const observationResult = await deriveAndPersistObservations({
    ...input,
    cutoff_at: boundary.cutoff_at,
  });
  if (canonicalJson(observationResult.artifact) !== canonicalJson(boundary.artifact)) {
    throw new Error('Rebuilt observation boundary conflicted with persisted explanation input');
  }
  const artifact = buildExplanationArtifact({
    normalization: traceResult.normalization,
    trace_artifact: traceResult.trace_artifact,
    observation_artifact: observationResult.artifact,
  });
  const persistence = await persistExplanationArtifact({
    database_path: input.database_path,
    artifact,
  });
  return { artifact, persistence };
}
