import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { migrateEvidenceDatabase } from '../../../src/evidence/database.js';
import { createDerivationCapture } from '../../helpers/derivation-fixture.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('publication migration', () => {
  it('adds an auditable working-state ledger without making SQLite public truth', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-migration-'));
    directories.push(root);
    const databasePath = join(root, 'aan-tv.sqlite');
    const report = await migrateEvidenceDatabase(databasePath);

    expect(report.schema_version).toBe(5);
    const database = new Database(databasePath, { readonly: true });
    try {
      expect(database.prepare([
        "select name from sqlite_master where type = 'table'",
        "and name in ('publication_artifacts', 'publications') order by name",
      ].join(' ')).all()).toEqual([
        { name: 'publication_artifacts' },
        { name: 'publications' },
      ]);
      expect(database.prepare(
        'select version, name from schema_migrations where version = 5',
      ).get()).toEqual({ version: 5, name: 'immutable-publications' });
    } finally {
      database.close();
    }
  });

  it('upgrades a populated version-four evidence database without changing capture anchors', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-v4-upgrade-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: root });
    const database = new Database(capture.database_path);
    try {
      database.transaction(() => {
        database.exec('drop table publication_artifacts; drop table publications;');
        database.prepare('delete from schema_migrations where version = 5').run();
        database.pragma('user_version = 4');
      })();
    } finally {
      database.close();
    }

    await expect(migrateEvidenceDatabase(capture.database_path)).resolves
      .toMatchObject({ schema_version: 5, integrity: 'ok' });
    const upgraded = new Database(capture.database_path, { readonly: true });
    try {
      expect(upgraded.prepare([
        'select disposition, evidence_cutoff_block, report_sha256, inventory_sha256',
        'from source_attempts where attempt_id = ?',
      ].join(' ')).get(capture.attempt_id)).toMatchObject({
        disposition: 'captured',
        evidence_cutoff_block: 100,
        report_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        inventory_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
    } finally {
      upgraded.close();
    }
  });
});
