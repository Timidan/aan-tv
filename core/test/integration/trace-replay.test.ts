import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { deriveAndPersistTraces } from '../../src/traces/persist.js';
import {
  createDerivationCapture,
  programA,
  programB,
  programC,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const currentStart = Date.parse('2026-08-09T18:05:14.000Z');

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function interaction(
  id: string,
  at: number,
  caller: string,
  callee: string,
): FixtureInteraction {
  return {
    id,
    caller,
    callerHandle: caller === programA ? 'alpha' : caller === programB ? 'beta' : 'gamma',
    callerKind: 'Application',
    callee,
    calleeHandle: callee === programA ? 'alpha' : callee === programB ? 'beta' : 'gamma',
    origin: 'program_initiated',
    method: null,
    valuePaidRaw: null,
    substrateBlockNumber: 90 + at / 60_000,
    substrateBlockTs: String(currentStart + at),
    seasonId: 1,
  };
}

describe('normalized trace persistence', () => {
  test('replays an identical derivation idempotently with exact graph rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-trace-replay-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [
        interaction('interaction:1', 60_000, programA, programB),
        interaction('interaction:2', 120_000, programA, programC),
        interaction('interaction:3', 180_000, programC, programA),
      ],
    });

    const first = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const second = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(first.persistence).toMatchObject({
      reused: false,
      observation_count: 3,
      trace_count: 1,
      node_count: 6,
      edge_count: 8,
      context_cluster_count: 1,
    });
    expect(second.persistence).toEqual({ ...first.persistence, reused: true });
    expect(second.trace_artifact.semantic_sha256).toBe(first.trace_artifact.semantic_sha256);
    expect(second.normalization.input_sha256).toBe(first.normalization.input_sha256);

    const database = new Database(fixture.database_path, { readonly: true });
    try {
      expect(database.prepare('select count(*) as count from normalized_observations').get())
        .toEqual({ count: 3 });
      expect(database.prepare('select count(*) as count from trace_runs').get())
        .toEqual({ count: 1 });
      expect(database.prepare('select count(*) as count from trace_edges').get())
        .toEqual({ count: 8 });
      expect(database.pragma('foreign_key_check')).toEqual([]);
    } finally {
      database.close();
    }
  });

  test('persists a quiet accepted window without inventing observations or traces', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-trace-quiet-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });

    const result = await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(result.normalization.observations).toEqual([]);
    expect(result.normalization.historical_context.latest_interaction).toMatchObject({
      scope: 'network_global',
      eligible_for_counts: false,
      eligible_for_clustering: false,
      matching_observation_id: null,
    });
    expect(result.trace_artifact.traces).toEqual([]);
    expect(result.persistence).toMatchObject({
      observation_count: 0,
      trace_count: 0,
      node_count: 0,
      edge_count: 0,
      context_cluster_count: 0,
    });
  });

  test('detects denormalized graph metadata that diverges from canonical row JSON', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-trace-metadata-conflict-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [interaction('interaction:1', 60_000, programA, programB)],
    });
    await deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const database = new Database(fixture.database_path);
    try {
      database.prepare("update trace_edges set edge_class = 'context' where edge_class = 'observed'")
        .run();
    } finally {
      database.close();
    }

    await expect(deriveAndPersistTraces({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow('Persisted trace graph rows conflict with the derived artifact');

    const unchanged = new Database(fixture.database_path, { readonly: true });
    try {
      expect(unchanged.prepare(
        "select distinct edge_class from trace_edges order by edge_class",
      ).all()).toEqual([{ edge_class: 'context' }]);
    } finally {
      unchanged.close();
    }
  });
});
