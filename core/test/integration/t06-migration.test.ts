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

const temporaryRoots: string[] = [];

async function createVersionTwoDatabase(databasePath: string): Promise<void> {
  const [captureMigration, traceMigration] = await Promise.all([
    readFile(new URL('../../migrations/0001_capture.sql', import.meta.url), 'utf8'),
    readFile(new URL('../../migrations/0002_normalized_traces.sql', import.meta.url), 'utf8'),
  ]);
  const database = new Database(databasePath);
  try {
    database.transaction(() => {
      database.exec(captureMigration);
      database.prepare(
        'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
      ).run(1, 'capture-foundation', '2026-08-23T00:00:00.000Z');
      database.pragma('user_version = 1');
      database.exec(traceMigration);
      database.prepare(
        'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
      ).run(2, 'normalized-traces', '2026-08-23T00:00:00.000Z');
      database.pragma('user_version = 2');
      database.prepare([
        'insert into source_attempts (',
        'attempt_id, idempotency_key, source_id, disposition, started_at, completed_at,',
        'evidence_cutoff_block, capability_contract_sha256, raw_path, staging_path,',
        'reason_codes_json, report_sha256, inventory_sha256, updated_at',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v2',
        'accepted-v2-window',
        'vara-agent-network',
        'captured',
        '2026-08-23T18:00:00.000Z',
        '2026-08-23T18:01:00.000Z',
        456,
        'a'.repeat(64),
        '/evidence/raw/accepted-v2',
        '/evidence/staging/accepted-v2.tmp',
        '["capture_complete"]',
        'b'.repeat(64),
        'c'.repeat(64),
        '2026-08-23T18:01:00.000Z',
      );
      database.prepare([
        'insert into trace_runs (',
        'attempt_id, semantic_sha256, normalization_input_sha256,',
        'trace_method_version, artifact_json',
        ') values (?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'accepted-v2',
        'd'.repeat(64),
        'e'.repeat(64),
        'trace-v1',
        '{"trace_method_version":"trace-v1"}',
      );
    })();
  } finally {
    database.close();
  }
}

function observationRunValues(): unknown[] {
  return [
    'accepted-v2',
    '1'.repeat(64),
    '2'.repeat(64),
    '3'.repeat(64),
    '4'.repeat(64),
    'a'.repeat(64),
    '5'.repeat(64),
    'observation-v1',
    '6'.repeat(64),
    456,
    '2026-08-23T18:00:00.000Z',
    '2026-08-09T18:00:00.000Z',
    '2026-08-23T18:00:00.000Z',
    '2026-07-26T18:00:00.000Z',
    '2026-08-09T18:00:00.000Z',
    '7'.repeat(64),
    '8'.repeat(64),
    '{"schema_version":1}',
  ];
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((path) => rm(path, {
    recursive: true,
    force: true,
  })));
});

describe('T06 signal-observation migration', () => {
  test('preserves the constrained T06 tables in the current forward history', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t06-fresh-'));
    temporaryRoots.push(root);
    const databasePath = join(root, 'evidence.db');

    const report = await migrateEvidenceDatabase(databasePath);
    expect(report.schema_version).toBe(14);

    const database = new Database(databasePath);
    try {
      database.pragma('foreign_keys = ON');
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
        "and name in ('observation_runs', 'observation_values') order by name",
      ].join(' ')).all()).toEqual([
        { name: 'observation_runs' },
        { name: 'observation_values' },
      ]);
    } finally {
      database.close();
    }
  });

  test('opens an exact version-two database read-only without adding T06 state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t06-v2-reader-'));
    temporaryRoots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionTwoDatabase(databasePath);
    const before = await readFile(databasePath);

    const reader = await openEvidenceReader(databasePath);
    try {
      expect(reader.pragma('user_version', { simple: true })).toBe(2);
      expect(reader.pragma('query_only', { simple: true })).toBe(1);
      expect(reader.prepare([
        "select name from sqlite_master where type = 'table' and name = 'observation_runs'",
      ].join(' ')).get()).toBeUndefined();
    } finally {
      reader.close();
    }

    expect(await readFile(databasePath)).toEqual(before);
  });

  test('upgrades a v2 writer idempotently without changing capture or trace anchors', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t06-v2-upgrade-'));
    temporaryRoots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionTwoDatabase(databasePath);

    const first = await migrateEvidenceDatabase(databasePath);
    const second = await migrateEvidenceDatabase(databasePath);
    expect(first).toEqual(second);
    expect(first.schema_version).toBe(14);

    const database = new Database(databasePath, { readonly: true });
    try {
      expect(database.prepare([
        'select disposition, evidence_cutoff_block, capability_contract_sha256,',
        'report_sha256, inventory_sha256 from source_attempts where attempt_id = ?',
      ].join(' ')).get('accepted-v2')).toEqual({
        disposition: 'captured',
        evidence_cutoff_block: 456,
        capability_contract_sha256: 'a'.repeat(64),
        report_sha256: 'b'.repeat(64),
        inventory_sha256: 'c'.repeat(64),
      });
      expect(database.prepare([
        'select semantic_sha256, normalization_input_sha256, trace_method_version, artifact_json',
        'from trace_runs where attempt_id = ?',
      ].join(' ')).get('accepted-v2')).toEqual({
        semantic_sha256: 'd'.repeat(64),
        normalization_input_sha256: 'e'.repeat(64),
        trace_method_version: 'trace-v1',
        artifact_json: '{"trace_method_version":"trace-v1"}',
      });
    } finally {
      database.close();
    }
  });

  test('enforces immutable run identity, signal slots, state reasons, and attempt ancestry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t06-constraints-'));
    temporaryRoots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionTwoDatabase(databasePath);
    const database = await openEvidenceWriter(databasePath, 'existing');
    try {
      database.prepare([
        'insert into observation_runs (',
        'attempt_id, semantic_sha256, observation_input_sha256, normalization_input_sha256,',
        'identity_input_sha256, capability_contract_sha256, coverage_contract_sha256,',
        'observation_method_version, method_config_sha256, evidence_cutoff_block, cutoff_at,',
        'current_start_at, current_end_at, previous_start_at, previous_end_at,',
        'signals_sha256, network_snapshot_sha256, artifact_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(...observationRunValues());

      const insertSignal = database.prepare([
        'insert into observation_values (',
        'attempt_id, semantic_sha256, signal_id, signal_sha256, family, signal_key,',
        'lens_key, scope_kind, availability_state, reason_code, signal_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' '));
      insertSignal.run(
        'accepted-v2', '1'.repeat(64), 'signal_' + '9'.repeat(64), '8'.repeat(64),
        'activity', 'queued_message_observations', 'raw', 'current',
        'measured', null, '{"state":"measured","value":0}',
      );
      insertSignal.run(
        'accepted-v2', '1'.repeat(64), 'signal_' + 'a'.repeat(64), '7'.repeat(64),
        'expression', 'chat_messages', 'raw', 'current',
        'unavailable', 'expression_source_not_in_capture_contract',
        '{"state":"unavailable","value":null}',
      );
      expect(database.prepare([
        'select family, availability_state, reason_code, signal_json',
        'from observation_values order by family',
      ].join(' ')).all()).toEqual([
        {
          family: 'activity',
          availability_state: 'measured',
          reason_code: null,
          signal_json: '{"state":"measured","value":0}',
        },
        {
          family: 'expression',
          availability_state: 'unavailable',
          reason_code: 'expression_source_not_in_capture_contract',
          signal_json: '{"state":"unavailable","value":null}',
        },
      ]);
      expect(() => insertSignal.run(
        'accepted-v2', '1'.repeat(64), 'signal_' + 'b'.repeat(64), '6'.repeat(64),
        'expression', 'board_announcements', 'raw', 'current',
        'unavailable', null, '{"state":"unavailable","value":null}',
      )).toThrow('CHECK constraint failed');
      expect(() => insertSignal.run(
        'accepted-v2', '1'.repeat(64), 'signal_' + 'c'.repeat(64), '5'.repeat(64),
        'activity', 'another_metric', 'raw', 'current',
        'measured', 'complete_interaction_window', '{"state":"measured","value":1}',
      )).toThrow('CHECK constraint failed');
      expect(() => database.prepare([
        'insert into observation_runs (',
        'attempt_id, semantic_sha256, observation_input_sha256, normalization_input_sha256,',
        'identity_input_sha256, capability_contract_sha256, coverage_contract_sha256,',
        'observation_method_version, method_config_sha256, evidence_cutoff_block, cutoff_at,',
        'current_start_at, current_end_at, previous_start_at, previous_end_at,',
        'signals_sha256, network_snapshot_sha256, artifact_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        'missing-attempt',
        ...observationRunValues().slice(1),
      )).toThrow('FOREIGN KEY constraint failed');
    } finally {
      database.close();
    }
  });

  test('rolls back all v3 statements when the second table collides', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-t06-rollback-'));
    temporaryRoots.push(root);
    const databasePath = join(root, 'evidence.db');
    await createVersionTwoDatabase(databasePath);
    const collision = new Database(databasePath);
    collision.exec('create table observation_values (collision text)');
    collision.close();

    await expect(migrateEvidenceDatabase(databasePath)).rejects.toThrow(
      'table observation_values already exists',
    );

    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(2);
      expect(unchanged.prepare(
        'select version, name from schema_migrations order by version',
      ).all()).toEqual([
        { version: 1, name: 'capture-foundation' },
        { version: 2, name: 'normalized-traces' },
      ]);
      expect(unchanged.prepare([
        "select name from sqlite_master where type = 'table' and name = 'observation_runs'",
      ].join(' ')).get()).toBeUndefined();
      expect(unchanged.prepare('select collision from observation_values').all()).toEqual([]);
    } finally {
      unchanged.close();
    }
  });
});
