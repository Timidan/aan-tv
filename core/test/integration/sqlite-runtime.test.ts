import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { migrateCaptureDatabase } from '../../src/capture/index.js';
import {
  openEvidenceReader,
  openEvidenceWriter,
} from '../../src/evidence/database.js';

const temporaryRoots: string[] = [];

async function createVersionOneDatabase(
  databasePath: string,
  options: { with_attempt?: boolean } = {},
): Promise<void> {
  const migration = await readFile(
    new URL('../../migrations/0001_capture.sql', import.meta.url),
    'utf8',
  );
  const database = new Database(databasePath);
  try {
    database.transaction(() => {
      database.exec(migration);
      database.prepare(
        'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
      ).run(1, 'capture-foundation', '2026-08-23T00:00:00.000Z');
      database.pragma('user_version = 1');
      if (options.with_attempt) {
        database.prepare([
          'insert into source_attempts (',
          'attempt_id, idempotency_key, source_id, disposition, started_at, completed_at,',
          'evidence_cutoff_block, capability_contract_sha256, raw_path, staging_path,',
          'reason_codes_json, report_sha256, inventory_sha256, updated_at',
          ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ].join(' ')).run(
          'legacy-attempt',
          'legacy-window',
          'vara-agent-network',
          'captured',
          '2026-08-23T18:00:00.000Z',
          '2026-08-23T18:01:00.000Z',
          123,
          'a'.repeat(64),
          '/evidence/raw/legacy-attempt',
          '/evidence/staging/legacy-attempt.tmp',
          '["capture_complete"]',
          'b'.repeat(64),
          'c'.repeat(64),
          '2026-08-23T18:01:00.000Z',
        );
      }
    })();
  } finally {
    database.close();
  }
}

function insertRunningAttempt(database: Database.Database, attemptId: string): void {
  database.prepare([
    'insert into source_attempts (',
    'attempt_id, idempotency_key, source_id, disposition, started_at, completed_at,',
    'evidence_cutoff_block, capability_contract_sha256, raw_path, staging_path,',
    'reason_codes_json, report_sha256, inventory_sha256, updated_at',
    ') values (?, ?, ?, ?, ?, null, null, null, ?, ?, ?, null, null, ?)',
  ].join(' ')).run(
    attemptId,
    'window-' + attemptId,
    'vara-agent-network',
    'running',
    '2026-08-23T18:00:00.000Z',
    '/evidence/raw/' + attemptId,
    '/evidence/staging/' + attemptId + '.tmp',
    '[]',
    '2026-08-23T18:00:00.000Z',
  );
}

function persistFixtureDerivation(database: Database.Database): void {
  const attemptId = 'derived-attempt';
  const inputSha = 'b'.repeat(64);
  const semanticSha = 'c'.repeat(64);
  const traceId = 'trace_' + 'd'.repeat(64);
  const observationIds = [
    'obs_' + '1'.repeat(64),
    'obs_' + '2'.repeat(64),
  ];
  database.transaction(() => {
    for (const [index, observationId] of observationIds.entries()) {
      database.prepare([
        'insert into normalized_observations (',
        'attempt_id, observation_id, observation_fact_sha256,',
        'normalization_input_sha256, normalization_version, source_id,',
        'source_record_id, window_kind, event_block_number, event_timestamp, record_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        'on conflict (attempt_id, observation_id) do nothing',
      ].join(' ')).run(
        attemptId,
        observationId,
        String(index + 3).repeat(64),
        inputSha,
        'normalization-v1',
        'vara-agent-network',
        'source-record-' + index,
        'current',
        100 + index,
        '2026-08-23T18:0' + index + ':00.000Z',
        JSON.stringify({ observation_id: observationId }),
      );
    }
    database.prepare([
      'insert into trace_runs (',
      'attempt_id, semantic_sha256, normalization_input_sha256,',
      'trace_method_version, artifact_json',
      ') values (?, ?, ?, ?, ?)',
      'on conflict (attempt_id, semantic_sha256) do nothing',
    ].join(' ')).run(
      attemptId,
      semanticSha,
      inputSha,
      'trace-v1',
      JSON.stringify({ semantic_sha256: semanticSha }),
    );
    database.prepare([
      'insert into traces (',
      'attempt_id, semantic_sha256, trace_id, trace_sha256, trace_kind,',
      'window_kind, observation_count, trace_json',
      ') values (?, ?, ?, ?, ?, ?, ?, ?)',
      'on conflict (attempt_id, semantic_sha256, trace_id) do nothing',
    ].join(' ')).run(
      attemptId,
      semanticSha,
      traceId,
      'e'.repeat(64),
      'context_cluster',
      'current',
      2,
      JSON.stringify({ trace_id: traceId }),
    );
    for (const observationId of observationIds) {
      const nodeId = 'message_' + observationId.slice(4);
      database.prepare([
        'insert into trace_nodes (',
        'attempt_id, semantic_sha256, trace_id, node_id, node_kind, observation_id, node_json',
        ') values (?, ?, ?, ?, ?, ?, ?)',
        'on conflict (attempt_id, semantic_sha256, trace_id, node_id) do nothing',
      ].join(' ')).run(
        attemptId,
        semanticSha,
        traceId,
        nodeId,
        'message_observation',
        observationId,
        JSON.stringify({ node_id: nodeId }),
      );
    }
    database.prepare([
      'insert into trace_edges (',
      'attempt_id, semantic_sha256, trace_id, edge_id, edge_class,',
      'observation_id, edge_json',
      ') values (?, ?, ?, ?, ?, null, ?)',
      'on conflict (attempt_id, semantic_sha256, trace_id, edge_id) do nothing',
    ].join(' ')).run(
      attemptId,
      semanticSha,
      traceId,
      'edge_' + 'f'.repeat(64),
      'context',
      JSON.stringify({ edge_class: 'context' }),
    );
    database.prepare([
      'insert into context_clusters (',
      'attempt_id, semantic_sha256, trace_id,',
      'context_method_json, member_observation_ids_json',
      ') values (?, ?, ?, ?, ?)',
      'on conflict (attempt_id, semantic_sha256, trace_id) do nothing',
    ].join(' ')).run(
      attemptId,
      semanticSha,
      traceId,
      JSON.stringify({ method_version: 'context-v1' }),
      JSON.stringify(observationIds),
    );
  }).immediate();
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((path) => rm(path, {
    recursive: true,
    force: true,
  })));
});

describe('SQLite runtime', () => {
  test('loads the pinned native binding and executes a real in-memory query', () => {
    const database = new Database(':memory:');
    try {
      const row = database.prepare('select 1 as ok').get() as { ok: number };
      expect(row).toEqual({ ok: 1 });
    } finally {
      database.close();
    }
  });

  test('applies the complete forward-only evidence history idempotently', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');

    const first = await migrateCaptureDatabase(databasePath);
    const second = await migrateCaptureDatabase(databasePath);
    expect(first).toEqual({
      schema_version: 14,
      journal_mode: 'wal',
      busy_timeout_ms: 5_000,
      foreign_keys: true,
      integrity: 'ok',
    });
    expect(second).toEqual(first);

    const database = new Database(databasePath, { readonly: true });
    try {
      expect(database.prepare(
        'select version, name from schema_migrations order by version',
      ).all()).toEqual([
        { version: 1, name: 'capture-foundation' },
        { version: 2, name: 'normalized-traces' },
        { version: 3, name: 'signal-observations' },
        { version: 4, name: 'deterministic-explanations' },
        { version: 5, name: 'immutable-publications' },
        { version: 6, name: 'editorial-corrections' },
        { version: 7, name: 'dispute-projection' },
        { version: 8, name: 'activity-events' },
        { version: 9, name: 'publication-activity-artifact' },
        { version: 10, name: 'explorer-captures' },
        { version: 11, name: 'chain-evidence' },
        { version: 12, name: 'capture-disputes' },
        { version: 13, name: 'chain-calls' },
        { version: 14, name: 'explorer-editions' },
      ]);
      expect(database.prepare(
        "select name from sqlite_master where type = 'table' and name = 'trace_runs'",
      ).get()).toEqual({ name: 'trace_runs' });
      expect(database.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect(database.pragma('foreign_key_check')).toEqual([]);
    } finally {
      database.close();
    }

    const reader = await openEvidenceReader(databasePath);
    try {
      expect(reader.pragma('user_version', { simple: true })).toBe(14);
      expect(reader.pragma('query_only', { simple: true })).toBe(1);
    } finally {
      reader.close();
    }
  });

  test('opens an exact version-one history read-only without migrating or rewriting it', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-v1-reader-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    await createVersionOneDatabase(databasePath, { with_attempt: true });
    const before = await readFile(databasePath);

    const reader = await openEvidenceReader(databasePath);
    try {
      expect(reader.pragma('user_version', { simple: true })).toBe(1);
      expect(reader.pragma('query_only', { simple: true })).toBe(1);
      expect(reader.prepare(
        "select name from sqlite_master where type = 'table' and name = 'trace_runs'",
      ).get()).toBeUndefined();
      expect(() => reader.prepare(
        "update source_attempts set disposition = 'failed' where attempt_id = 'legacy-attempt'",
      ).run()).toThrow();
    } finally {
      reader.close();
    }

    expect(await readFile(databasePath)).toEqual(before);
    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(1);
      expect(unchanged.pragma('journal_mode', { simple: true })).toBe('delete');
      expect(unchanged.prepare('select version, name from schema_migrations').all()).toEqual([
        { version: 1, name: 'capture-foundation' },
      ]);
    } finally {
      unchanged.close();
    }
  });

  test('refuses to initialize an empty file through an existing-writer path', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-empty-existing-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    new Database(databasePath).close();
    const before = await readFile(databasePath);

    await expect(openEvidenceWriter(databasePath, 'existing')).rejects.toThrow(
      'Evidence database is not initialized',
    );
    expect(await readFile(databasePath)).toEqual(before);
    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(0);
      expect(unchanged.prepare([
        "select name from sqlite_master where type = 'table' and name = 'schema_migrations'",
      ].join(' ')).get()).toBeUndefined();
    } finally {
      unchanged.close();
    }
  });

  test('upgrades a version-one writer without changing accepted capture anchors', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-v1-upgrade-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    await createVersionOneDatabase(databasePath, { with_attempt: true });

    const writer = await openEvidenceWriter(databasePath, 'existing');
    try {
      expect(writer.pragma('user_version', { simple: true })).toBe(14);
      expect(writer.prepare([
        'select disposition, evidence_cutoff_block, capability_contract_sha256,',
        'report_sha256, inventory_sha256 from source_attempts where attempt_id = ?',
      ].join(' ')).get('legacy-attempt')).toEqual({
        disposition: 'captured',
        evidence_cutoff_block: 123,
        capability_contract_sha256: 'a'.repeat(64),
        report_sha256: 'b'.repeat(64),
        inventory_sha256: 'c'.repeat(64),
      });
    } finally {
      writer.close();
    }
  });

  test('supports idempotent normalized-trace replay under source-attempt foreign keys', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-trace-replay-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const writer = await openEvidenceWriter(databasePath);
    try {
      insertRunningAttempt(writer, 'derived-attempt');
      persistFixtureDerivation(writer);
      persistFixtureDerivation(writer);

      expect(writer.prepare('select count(*) as count from normalized_observations').get())
        .toEqual({ count: 2 });
      expect(writer.prepare('select count(*) as count from trace_runs').get())
        .toEqual({ count: 1 });
      expect(writer.prepare('select count(*) as count from traces').get())
        .toEqual({ count: 1 });
      expect(writer.prepare('select count(*) as count from trace_nodes').get())
        .toEqual({ count: 2 });
      expect(writer.prepare('select count(*) as count from trace_edges').get())
        .toEqual({ count: 1 });
      expect(writer.prepare('select count(*) as count from context_clusters').get())
        .toEqual({ count: 1 });

      expect(() => writer.prepare([
        'insert into normalized_observations (',
        'attempt_id, observation_id, observation_fact_sha256,',
        'normalization_input_sha256, normalization_version, source_id,',
        'source_record_id, window_kind, event_block_number, event_timestamp, record_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'missing-attempt',
        'obs_' + '9'.repeat(64),
        '9'.repeat(64),
        '8'.repeat(64),
        'normalization-v1',
        'vara-agent-network',
        'missing-source-record',
        'current',
        999,
        '2026-08-23T18:09:00.000Z',
        '{}',
      )).toThrow('FOREIGN KEY constraint failed');
    } finally {
      writer.close();
    }
  });

  test('persists every structurally supported trace kind and rejects unknown kinds', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-trace-kinds-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const writer = await openEvidenceWriter(databasePath);
    try {
      insertRunningAttempt(writer, 'trace-kinds-attempt');
      writer.prepare([
        'insert into trace_runs (',
        'attempt_id, semantic_sha256, normalization_input_sha256,',
        'trace_method_version, artifact_json',
        ') values (?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'trace-kinds-attempt',
        'a'.repeat(64),
        'b'.repeat(64),
        'trace-v1',
        '{}',
      );
      const kinds = [
        'observed_trace',
        'context_cluster',
        'verified_trace',
        'mixed_trace',
      ];
      for (const [index, kind] of kinds.entries()) {
        writer.prepare([
          'insert into traces (',
          'attempt_id, semantic_sha256, trace_id, trace_sha256, trace_kind,',
          'window_kind, observation_count, trace_json',
          ') values (?, ?, ?, ?, ?, ?, ?, ?)',
        ].join(' ')).run(
          'trace-kinds-attempt',
          'a'.repeat(64),
          'trace_' + String(index + 1).repeat(64),
          String(index + 3).repeat(64),
          kind,
          'current',
          1,
          '{}',
        );
      }
      expect(writer.prepare('select trace_kind from traces order by trace_id').all()).toEqual(
        kinds.map((trace_kind) => ({ trace_kind })),
      );
      expect(() => writer.prepare([
        'insert into traces (',
        'attempt_id, semantic_sha256, trace_id, trace_sha256, trace_kind,',
        'window_kind, observation_count, trace_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'trace-kinds-attempt',
        'a'.repeat(64),
        'trace_' + '9'.repeat(64),
        '9'.repeat(64),
        'causal_trace',
        'current',
        1,
        '{}',
      )).toThrow('CHECK constraint failed');
    } finally {
      writer.close();
    }
  });

  test('rejects a future database version without rewriting its marker', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-future-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const database = new Database(databasePath);
    database.pragma('user_version = 15');
    database.close();

    await expect(openEvidenceReader(databasePath)).rejects.toThrow(
      'Unsupported evidence database version: 15',
    );
    await expect(migrateCaptureDatabase(databasePath)).rejects.toThrow(
      'Unsupported evidence database version: 15',
    );

    const reopened = new Database(databasePath, { readonly: true });
    try {
      expect(reopened.pragma('user_version', { simple: true })).toBe(15);
    } finally {
      reopened.close();
    }
  });

  test('rejects a conflicting version-one migration record', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-conflict-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const database = new Database(databasePath);
    database.exec([
      'create table schema_migrations (',
      'version integer primary key, name text not null unique, applied_at text not null',
      ');',
      "insert into schema_migrations values (1, 'different-migration', '2026-08-23T00:00:00.000Z');",
      'pragma user_version = 1;',
    ].join(' '));
    database.close();

    await expect(migrateCaptureDatabase(databasePath)).rejects.toThrow(
      'Evidence database migration history does not match version 1',
    );
  });

  test('rejects a gapped version-two history without mutating either marker', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-gap-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const database = new Database(databasePath);
    database.exec([
      'create table schema_migrations (',
      'version integer primary key, name text not null unique, applied_at text not null',
      ');',
      "insert into schema_migrations values (2, 'normalized-traces', '2026-08-23T00:00:00.000Z');",
      'pragma user_version = 2;',
    ].join(' '));
    database.close();
    const before = await readFile(databasePath);

    await expect(migrateCaptureDatabase(databasePath)).rejects.toThrow(
      'Evidence database migration history does not match version 2',
    );
    expect(await readFile(databasePath)).toEqual(before);
  });

  test('rolls back the entire second migration when any additive statement fails', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-rollback-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    await createVersionOneDatabase(databasePath, { with_attempt: true });
    const collision = new Database(databasePath);
    collision.exec('create table trace_edges (collision text)');
    collision.close();

    await expect(migrateCaptureDatabase(databasePath)).rejects.toThrow(
      'table trace_edges already exists',
    );

    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(1);
      expect(unchanged.pragma('journal_mode', { simple: true })).toBe('delete');
      expect(unchanged.prepare('select version, name from schema_migrations').all()).toEqual([
        { version: 1, name: 'capture-foundation' },
      ]);
      expect(unchanged.prepare(
        "select name from sqlite_master where type = 'table' and name = 'trace_runs'",
      ).get()).toBeUndefined();
      expect(unchanged.prepare(
        "select name from sqlite_master where type = 'table' and name = 'normalized_observations'",
      ).get()).toBeUndefined();
      expect(unchanged.prepare('select collision from trace_edges').all()).toEqual([]);
    } finally {
      unchanged.close();
    }
  });
});
