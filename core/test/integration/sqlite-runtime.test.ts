import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { migrateCaptureDatabase } from '../../src/capture/index.js';

const temporaryRoots: string[] = [];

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

  test('applies the forward-only capture migration idempotently with runtime safeguards', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');

    const first = await migrateCaptureDatabase(databasePath);
    const second = await migrateCaptureDatabase(databasePath);
    expect(first).toEqual({
      schema_version: 1,
      journal_mode: 'wal',
      busy_timeout_ms: 5_000,
      foreign_keys: true,
      integrity: 'ok',
    });
    expect(second).toEqual(first);

    const database = new Database(databasePath, { readonly: true });
    try {
      expect(database.prepare('select version, name from schema_migrations').all()).toEqual([
        { version: 1, name: 'capture-foundation' },
      ]);
      expect(database.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect(database.pragma('foreign_key_check')).toEqual([]);
    } finally {
      database.close();
    }
  });

  test('rejects a future database version without rewriting its marker', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-future-migration-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'capture.db');
    const database = new Database(databasePath);
    database.pragma('user_version = 2');
    database.close();

    await expect(migrateCaptureDatabase(databasePath)).rejects.toThrow(
      'Unsupported capture database version: 2',
    );

    const reopened = new Database(databasePath, { readonly: true });
    try {
      expect(reopened.pragma('user_version', { simple: true })).toBe(2);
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
      'Capture database migration history does not match version 1',
    );
  });
});
