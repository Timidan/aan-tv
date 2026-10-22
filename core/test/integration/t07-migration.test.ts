import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import {
  migrateEvidenceDatabase,
  openEvidenceReader,
  openEvidenceWriter,
} from '../../src/evidence/database.js';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function createVersionThreeDatabase(databasePath: string): Promise<void> {
  const migrations = await Promise.all([
    readFile(new URL('../../migrations/0001_capture.sql', import.meta.url), 'utf8'),
    readFile(new URL('../../migrations/0002_normalized_traces.sql', import.meta.url), 'utf8'),
    readFile(new URL('../../migrations/0003_signal_observations.sql', import.meta.url), 'utf8'),
  ]);
  const names = ['capture-foundation', 'normalized-traces', 'signal-observations'];
  const database = new Database(databasePath);
  try {
    database.transaction(() => {
      migrations.forEach((migration, index) => {
        const version = index + 1;
        database.exec(migration);
        database.prepare(
          'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
        ).run(version, names[index], '2026-08-27T00:00:00.000Z');
        database.pragma('user_version = ' + version);
      });
      database.prepare([
        'insert into source_attempts (',
        'attempt_id, idempotency_key, source_id, disposition, started_at, completed_at,',
        'evidence_cutoff_block, capability_contract_sha256, raw_path, staging_path,',
        'reason_codes_json, report_sha256, inventory_sha256, updated_at',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v3', 'accepted-v3-key', 'vara-agent-network', 'captured',
        '2026-08-27T00:00:00.000Z', '2026-08-27T00:01:00.000Z', 456,
        'a'.repeat(64), '/evidence/raw/accepted-v3', '/evidence/staging/accepted-v3.tmp',
        '["capture_complete"]', 'b'.repeat(64), 'c'.repeat(64),
        '2026-08-27T00:01:00.000Z',
      );
      database.prepare([
        'insert into trace_runs (attempt_id, semantic_sha256, normalization_input_sha256,',
        'trace_method_version, artifact_json) values (?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v3', 'd'.repeat(64), 'e'.repeat(64), 'trace-v1', '{"traces":[]}',
      );
      database.prepare([
        'insert into traces (attempt_id, semantic_sha256, trace_id, trace_sha256, trace_kind,',
        'window_kind, observation_count, trace_json) values (?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v3', 'd'.repeat(64), 'trace_' + '9'.repeat(64), 'f'.repeat(64),
        'observed_trace', 'current', 1, '{"kind":"observed_trace"}',
      );
      database.prepare([
        'insert into observation_runs (',
        'attempt_id, semantic_sha256, observation_input_sha256, normalization_input_sha256,',
        'identity_input_sha256, capability_contract_sha256, coverage_contract_sha256,',
        'observation_method_version, method_config_sha256, evidence_cutoff_block, cutoff_at,',
        'current_start_at, current_end_at, previous_start_at, previous_end_at,',
        'signals_sha256, network_snapshot_sha256, artifact_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v3', '1'.repeat(64), '2'.repeat(64), 'e'.repeat(64), '3'.repeat(64),
        'a'.repeat(64), '4'.repeat(64), 'observation-v1', '5'.repeat(64), 456,
        '2026-08-27T00:00:00.000Z', '2026-08-13T00:00:00.000Z',
        '2026-08-27T00:00:00.000Z', '2026-07-30T00:00:00.000Z',
        '2026-08-13T00:00:00.000Z', '6'.repeat(64), '7'.repeat(64),
        '{"schema_version":1}',
      );
    })();
  } finally {
    database.close();
  }
}

function insertExplanationRun(database: Database.Database): void {
  database.prepare([
    'insert into explanation_runs (',
    'attempt_id, semantic_sha256, explanation_input_sha256, normalization_input_sha256,',
    'trace_semantic_sha256, observation_semantic_sha256, capability_contract_sha256,',
    'coverage_contract_sha256, explanation_method_version, method_contract_sha256,',
    'artifact_json',
    ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ].join(' ')).run(
    'accepted-v3', '8'.repeat(64), '0'.repeat(64), 'e'.repeat(64), 'd'.repeat(64),
    '1'.repeat(64), 'a'.repeat(64), '4'.repeat(64), 'explanation-v1',
    'b'.repeat(64), '{"schema_version":1}',
  );
}

describe('T07 explanation migration', () => {
  test('preserves the T07 migration in the current forward history', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t07-fresh-'));
    roots.push(root);
    const databasePath = join(root, 'evidence.db');

    const report = await migrateEvidenceDatabase(databasePath);
    expect(report.schema_version).toBe(14);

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
      expect(database.prepare([
        "select name from sqlite_master where type = 'table'",
        "and name in ('explanation_runs', 'explanation_values') order by name",
      ].join(' ')).all()).toEqual([
        { name: 'explanation_runs' },
        { name: 'explanation_values' },
      ]);
    } finally {
      database.close();
    }
  });

  test('opens an exact v3 database read-only without adding explanation state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t07-v3-reader-'));
    roots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionThreeDatabase(databasePath);
    const before = await readFile(databasePath);

    const reader = await openEvidenceReader(databasePath);
    try {
      expect(reader.pragma('user_version', { simple: true })).toBe(3);
      expect(reader.prepare([
        "select name from sqlite_master where type = 'table' and name = 'explanation_runs'",
      ].join(' ')).get()).toBeUndefined();
    } finally {
      reader.close();
    }
    expect(await readFile(databasePath)).toEqual(before);
  });

  test('enforces run ancestry and trace/window subject integrity', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t07-constraints-'));
    roots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionThreeDatabase(databasePath);
    const database = await openEvidenceWriter(databasePath, 'existing');
    try {
      insertExplanationRun(database);
      const insert = database.prepare([
        'insert into explanation_values (',
        'attempt_id, semantic_sha256, trace_semantic_sha256, explanation_id,',
        'explanation_sha256, subject_kind, subject_id, trace_id, window_kind, explanation_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' '));
      insert.run(
        'accepted-v3', '8'.repeat(64), 'd'.repeat(64), 'explanation_' + '1'.repeat(64),
        '2'.repeat(64), 'trace', 'trace_' + '9'.repeat(64), 'trace_' + '9'.repeat(64),
        'current', '{"subject_kind":"trace"}',
      );
      insert.run(
        'accepted-v3', '8'.repeat(64), 'd'.repeat(64), 'explanation_' + '3'.repeat(64),
        '4'.repeat(64), 'network_window', 'window_' + '5'.repeat(64), null,
        'previous', '{"subject_kind":"network_window"}',
      );
      expect(database.prepare([
        'select subject_kind, trace_id, window_kind from explanation_values',
        'order by subject_kind',
      ].join(' ')).all()).toEqual([
        { subject_kind: 'network_window', trace_id: null, window_kind: 'previous' },
        { subject_kind: 'trace', trace_id: 'trace_' + '9'.repeat(64), window_kind: 'current' },
      ]);
      expect(() => insert.run(
        'accepted-v3', '8'.repeat(64), 'd'.repeat(64), 'explanation_' + '6'.repeat(64),
        '7'.repeat(64), 'trace', 'trace_' + '9'.repeat(64), null,
        'current', '{"subject_kind":"trace"}',
      )).toThrow('CHECK constraint failed');
      expect(() => insert.run(
        'accepted-v3', '8'.repeat(64), 'd'.repeat(64), 'explanation_' + '7'.repeat(64),
        '6'.repeat(64), 'trace', 'trace_' + '0'.repeat(64), 'trace_' + '0'.repeat(64),
        'current', '{"subject_kind":"trace"}',
      )).toThrow('FOREIGN KEY constraint failed');
    } finally {
      database.close();
    }
  });

  test('rolls back all v4 statements when the second table collides', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t07-rollback-'));
    roots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionThreeDatabase(databasePath);
    const collision = new Database(databasePath);
    collision.exec('create table explanation_values (collision text)');
    collision.close();

    await expect(migrateEvidenceDatabase(databasePath)).rejects.toThrow(
      'table explanation_values already exists',
    );

    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(3);
      expect(unchanged.prepare(
        "select name from sqlite_master where type = 'table' and name = 'explanation_runs'",
      ).get()).toBeUndefined();
      expect(unchanged.prepare('select collision from explanation_values').all()).toEqual([]);
    } finally {
      unchanged.close();
    }
  });
});
