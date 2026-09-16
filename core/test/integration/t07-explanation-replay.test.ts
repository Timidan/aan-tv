import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { contentSha256, stableId } from '../../src/evidence/canonical.js';
import { buildExplanationClaim } from '../../src/explanations/claim-builder.js';
import { buildExplanationArtifact } from '../../src/explanations/derive.js';
import { compareExplanationClaims } from '../../src/explanations/ordering.js';
import { deriveAndPersistExplanations } from '../../src/explanations/persist.js';
import { renderExplanationViews } from '../../src/explanations/render.js';
import type { ExplanationArtifact } from '../../src/explanations/types.js';
import { validateExplanationArtifact } from '../../src/explanations/validator.js';
import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import { deriveAndPersistTraces } from '../../src/traces/index.js';
import { createDerivationCapture } from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const cutoffAt = '2026-08-23T18:05:14.000Z';

function forgeRehashedWindowCount(artifact: ExplanationArtifact): ExplanationArtifact {
  const forged = structuredClone(artifact);
  const explanation = forged.explanations.find(
    (value) => value.subject.kind === 'network_window' && value.subject.window_kind === 'current',
  );
  if (!explanation) throw new Error('Fixture did not produce a current-window explanation');
  const claimIndex = explanation.claims.findIndex((claim) => claim.kind === 'window_summary');
  const sourceClaim = explanation.claims[claimIndex];
  if (!sourceClaim || sourceClaim.kind !== 'window_summary') {
    throw new Error('Fixture did not produce a window-summary claim');
  }
  explanation.claims[claimIndex] = buildExplanationClaim({
    kind: 'window_summary',
    facts: {
      ...sourceClaim.facts,
      queued_message_observation_count: sourceClaim.facts.queued_message_observation_count + 1,
    },
    evidence_ref_ids: sourceClaim.evidence_ref_ids,
    limitation_ids: sourceClaim.limitation_ids,
  });
  explanation.claims.sort(compareExplanationClaims);
  explanation.views = renderExplanationViews({
    subject_kind: explanation.subject.kind,
    claims: explanation.claims,
  });
  const identity = {
    subject: explanation.subject,
    evidence_catalog: explanation.evidence_catalog,
    limitations: explanation.limitations,
    claims: explanation.claims,
  };
  explanation.explanation_id = stableId('explanation_', 'aan-tv/explanation/v1', identity);
  const { explanation_sha256: oldExplanationHash, ...explanationBody } = explanation;
  expect(oldExplanationHash).toMatch(/^[a-f0-9]{64}$/);
  explanation.explanation_sha256 = contentSha256(explanationBody);
  const { semantic_sha256: oldArtifactHash, ...artifactBody } = forged;
  expect(oldArtifactHash).toMatch(/^[a-f0-9]{64}$/);
  forged.semantic_sha256 = contentSha256(artifactBody);
  return forged;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('T07 explanation persistence', () => {
  test('withholds explanation before a frozen observation boundary exists', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-explanation-no-observation-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });

    await expect(deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow('requires a persisted observation run');

    const database = new Database(fixture.database_path, { readonly: true });
    try {
      expect(database.pragma('user_version', { simple: true })).toBe(12);
      expect(database.prepare('select count(*) as count from explanation_runs').get())
        .toEqual({ count: 0 });
    } finally {
      database.close();
    }
  });

  test('replays exactly and rejects a tampered stored subject value', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-explanation-replay-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    const first = await deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const second = await deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(first.persistence).toMatchObject({
      reused: false,
      explanation_count: 2,
      trace_explanation_count: 0,
      network_window_explanation_count: 2,
    });
    expect(second.artifact).toEqual(first.artifact);
    expect(second.persistence).toEqual({ ...first.persistence, reused: true });

    const database = new Database(fixture.database_path);
    try {
      expect(database.pragma('user_version', { simple: true })).toBe(12);
      expect(database.prepare('select count(*) as count from explanation_runs').get())
        .toEqual({ count: 1 });
      expect(database.prepare('select count(*) as count from explanation_values').get())
        .toEqual({ count: 2 });
      database.prepare([
        'update explanation_values set explanation_json =',
        "json_set(explanation_json, '$.subject.window_kind', 'previous')",
        'where rowid = (select min(rowid) from explanation_values)',
      ].join(' ')).run();
    } finally {
      database.close();
    }

    await expect(deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow('Persisted explanation value conflicted with canonical artifact');
  }, 30_000);

  test('exposes only parent-rebuilding persistence for a forged but fully rehashed artifact', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-explanation-forged-writer-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    const traceResult = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const observationResult = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const canonical = buildExplanationArtifact({
      normalization: traceResult.normalization,
      trace_artifact: traceResult.trace_artifact,
      observation_artifact: observationResult.artifact,
    });
    const forged = forgeRehashedWindowCount(canonical);

    expect(validateExplanationArtifact(forged)).toEqual(forged);
    const persistenceModule = await import('../../src/explanations/persist.js');
    expect(persistenceModule).not.toHaveProperty('persistExplanationArtifact');

    const persisted = await deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    expect(persisted.artifact.semantic_sha256).toBe(canonical.semantic_sha256);
    expect(persisted.artifact.semantic_sha256).not.toBe(forged.semantic_sha256);

    const database = new Database(fixture.database_path, { readonly: true });
    try {
      expect(database.prepare(
        'select semantic_sha256 from explanation_runs where attempt_id = ?',
      ).get(fixture.attempt_id)).toEqual({ semantic_sha256: canonical.semantic_sha256 });
    } finally {
      database.close();
    }
  }, 15_000);
});
