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

    expect(report.schema_version).toBe(14);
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
      expect(database.prepare(
        'select version, name from schema_migrations where version = 9',
      ).get()).toEqual({ version: 9, name: 'publication-activity-artifact' });
      expect((database.prepare([
        "select sql from sqlite_master where type = 'table'",
        "and name = 'publication_artifacts'",
      ].join(' ')).get() as { sql: string }).sql).toContain("'activity'");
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
        database.exec([
          'drop table chain_events;',
          'drop table chain_extrinsics;',
          'drop table chain_blocks;',
          'drop table chain_capture_ranges;',
          'drop table chain_capture_runs;',
          'drop table chain_networks;',
          'drop table explorer_editions;',
          'drop table explorer_records;',
          'drop table explorer_current;',
          'drop table explorer_captures;',
          'drop table activity_withheld_records;',
          'drop table activity_events;',
          'drop table activity_programs;',
          'drop table activity_participants;',
          'drop table activity_runs;',
        ].join(' '));
        database.exec('drop table disputes_public; drop table dispute_receipts;');
        database.exec('drop table corrections; drop table editions;');
        database.exec('drop table publication_artifacts; drop table publications;');
        database.prepare('delete from schema_migrations where version in (5, 6, 7, 8, 9, 10, 11, 12, 13, 14)').run();
        database.pragma('user_version = 4');
      })();
    } finally {
      database.close();
    }

    await expect(migrateEvidenceDatabase(capture.database_path)).resolves
      .toMatchObject({ schema_version: 14, integrity: 'ok' });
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

  it('preserves populated publication artifact rows through the version-six rebuild', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-v5-upgrade-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: root });
    const publicationId = 'pub_' + 'a'.repeat(64);
    const database = new Database(capture.database_path);
    try {
      database.transaction(() => {
        database.exec([
          'drop table chain_events;',
          'drop table chain_extrinsics;',
          'drop table chain_blocks;',
          'drop table chain_capture_ranges;',
          'drop table chain_capture_runs;',
          'drop table chain_networks;',
          'drop table explorer_editions;',
          'drop table explorer_records;',
          'drop table explorer_current;',
          'drop table explorer_captures;',
          'drop table activity_withheld_records;',
          'drop table activity_events;',
          'drop table activity_programs;',
          'drop table activity_participants;',
          'drop table activity_runs;',
        ].join(' '));
        database.exec('drop table disputes_public; drop table dispute_receipts;');
        database.exec('drop table corrections; drop table editions;');
        database.exec('drop table publication_artifacts;');
        database.exec(`
          create table publication_artifacts (
            publication_id text not null,
            artifact_name text not null check (
              artifact_name in ('normalization', 'traces', 'observations', 'explanations')
            ),
            artifact_path text not null check (length(trim(artifact_path)) > 0),
            artifact_sha256 text not null check (
              length(artifact_sha256) = 64
              and artifact_sha256 not glob '*[^0-9a-f]*'
            ),
            primary key (publication_id, artifact_name),
            unique (publication_id, artifact_path),
            foreign key (publication_id) references publications (publication_id) on delete restrict
          )
        `);
        database.prepare([
          'insert into publications (publication_id, attempt_id, core_sha256,',
          'input_pack_sha256, method_release_sha256, publication_path, publisher_id, key_id,',
          'release_created_at, release_promoted_at, state)',
          "values (?, ?, ?, ?, ?, ?, 'aan-tv', 'migration-key', ?, ?, 'verified')",
        ].join(' ')).run(
          publicationId,
          capture.attempt_id,
          'a'.repeat(64),
          'b'.repeat(64),
          'c'.repeat(64),
          '/var/lib/aan-tv/publications/' + publicationId,
          '2026-08-27T00:00:00.000Z',
          '2026-08-27T00:00:01.000Z',
        );
        database.prepare([
          'insert into publication_artifacts',
          '(publication_id, artifact_name, artifact_path, artifact_sha256)',
          "values (?, 'normalization', 'normalization.json', ?)",
        ].join(' ')).run(publicationId, 'd'.repeat(64));
        database.prepare('delete from schema_migrations where version in (6, 7, 8, 9, 10, 11, 12, 13, 14)').run();
        database.pragma('user_version = 5');
      })();
    } finally {
      database.close();
    }

    await expect(migrateEvidenceDatabase(capture.database_path)).resolves
      .toMatchObject({ schema_version: 14, integrity: 'ok' });
    const upgraded = new Database(capture.database_path, { readonly: true });
    try {
      expect(upgraded.prepare([
        'select publication_id, artifact_name, artifact_path, artifact_sha256',
        'from publication_artifacts',
      ].join(' ')).all()).toEqual([{
        publication_id: publicationId,
        artifact_name: 'normalization',
        artifact_path: 'normalization.json',
        artifact_sha256: 'd'.repeat(64),
      }]);
    } finally {
      upgraded.close();
    }
  });
});
