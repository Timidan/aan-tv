import { access, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import Database from 'better-sqlite3';

export type EvidenceWriterMode = 'open-or-create' | 'existing';

export interface EvidenceDatabaseReport {
  schema_version: number;
  journal_mode: string;
  busy_timeout_ms: number;
  foreign_keys: boolean;
  integrity: 'ok';
}

interface MigrationDefinition {
  version: number;
  name: string;
  applied_at: string;
  resource: URL;
}

interface MigrationRow {
  version: number;
  name: string;
}

const MIGRATIONS: readonly MigrationDefinition[] = Object.freeze([
  Object.freeze({
    version: 1,
    name: 'capture-foundation',
    applied_at: '2026-08-23T00:00:00.000Z',
    resource: new URL('../../migrations/0001_capture.sql', import.meta.url),
  }),
  Object.freeze({
    version: 2,
    name: 'normalized-traces',
    applied_at: '2026-08-23T00:00:00.000Z',
    resource: new URL('../../migrations/0002_normalized_traces.sql', import.meta.url),
  }),
  Object.freeze({
    version: 3,
    name: 'signal-observations',
    applied_at: '2026-08-23T00:00:00.000Z',
    resource: new URL('../../migrations/0003_signal_observations.sql', import.meta.url),
  }),
  Object.freeze({
    version: 4,
    name: 'deterministic-explanations',
    applied_at: '2026-08-27T00:00:00.000Z',
    resource: new URL('../../migrations/0004_explanations.sql', import.meta.url),
  }),
  Object.freeze({
    version: 5,
    name: 'immutable-publications',
    applied_at: '2026-08-27T00:00:00.000Z',
    resource: new URL('../../migrations/0005_publications.sql', import.meta.url),
  }),
  Object.freeze({
    version: 6,
    name: 'editorial-corrections',
    applied_at: '2026-08-28T00:00:00.000Z',
    resource: new URL('../../migrations/0006_editorial_corrections.sql', import.meta.url),
  }),
  Object.freeze({
    version: 7,
    name: 'dispute-projection',
    applied_at: '2026-08-28T00:00:00.000Z',
    resource: new URL('../../migrations/0007_disputes.sql', import.meta.url),
  }),
  Object.freeze({
    version: 8,
    name: 'activity-events',
    applied_at: '2026-09-04T00:00:00.000Z',
    resource: new URL('../../migrations/0008_activity_events.sql', import.meta.url),
  }),
  Object.freeze({
    version: 9,
    name: 'publication-activity-artifact',
    applied_at: '2026-09-04T00:00:00.000Z',
    resource: new URL('../../migrations/0009_publication_activity_artifact.sql', import.meta.url),
  }),
  Object.freeze({ version: 10, name: 'explorer-captures', applied_at: '2026-09-12T00:00:00.000Z', resource: new URL('../../migrations/0010_explorer.sql', import.meta.url) }),
  Object.freeze({ version: 11, name: 'chain-evidence', applied_at: '2026-09-12T00:00:00.000Z', resource: new URL('../../migrations/0011_chain_evidence.sql', import.meta.url) }),
  Object.freeze({ version: 12, name: 'capture-disputes', applied_at: '2026-09-12T00:00:00.000Z', resource: new URL('../../migrations/0012_capture_disputes.sql', import.meta.url) }),
  Object.freeze({ version: 13, name: 'chain-calls', applied_at: '2026-10-22T00:00:00.000Z', resource: new URL('../../migrations/0013_chain_calls.sql', import.meta.url) }),
  Object.freeze({ version: 14, name: 'explorer-editions', applied_at: '2026-10-22T00:00:00.000Z', resource: new URL('../../migrations/0014_explorer_editions.sql', import.meta.url) }),
]);

const LATEST_SCHEMA_VERSION = MIGRATIONS.length;

function isEnoent(error: unknown): boolean {
  return error !== null
    && typeof error === 'object'
    && 'code' in error
    && error.code === 'ENOENT';
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

function migrationHistory(database: Database.Database): MigrationRow[] | null {
  const table = database.prepare(
    "select 1 as present from sqlite_master where type = 'table' and name = 'schema_migrations'",
  ).get() as { present: number } | undefined;
  if (!table) return null;
  try {
    return database.prepare(
      'select version, name from schema_migrations order by version asc',
    ).all() as MigrationRow[];
  } catch (error) {
    throw new Error('Evidence database migration history is unreadable', { cause: error });
  }
}

function userSchemaObjectCount(database: Database.Database): number {
  const row = database.prepare([
    'select count(*) as count from sqlite_master',
    "where name not like 'sqlite_%'",
  ].join(' ')).get() as { count: number };
  return row.count;
}

function validatedSchemaVersion(
  database: Database.Database,
  options: { allow_empty: boolean },
): number {
  const version = database.pragma('user_version', { simple: true }) as number;
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new Error('Evidence database has an invalid schema version');
  }
  if (version > LATEST_SCHEMA_VERSION) {
    throw new Error('Unsupported evidence database version: ' + version);
  }

  const history = migrationHistory(database);
  if (version === 0) {
    if (!options.allow_empty || history !== null || userSchemaObjectCount(database) !== 0) {
      throw new Error('Evidence database migration history does not match version 0');
    }
    return version;
  }

  const expected = MIGRATIONS.slice(0, version);
  const matches = history !== null
    && history.length === expected.length
    && history.every((row, index) => (
      row.version === expected[index]?.version
      && row.name === expected[index]?.name
    ));
  if (!matches) {
    throw new Error(
      'Evidence database migration history does not match version ' + version,
    );
  }
  return version;
}

function configureConnection(database: Database.Database): void {
  database.pragma('synchronous = FULL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
}

function verifyIntegrity(database: Database.Database): void {
  const integrity = database.pragma('integrity_check') as Array<{ integrity_check: string }>;
  if (integrity.length !== 1 || integrity[0]?.integrity_check !== 'ok') {
    throw new Error('SQLite integrity check failed');
  }
  const foreignKeys = database.pragma('foreign_key_check') as unknown[];
  if (foreignKeys.length > 0) throw new Error('SQLite foreign-key check failed');
}

function inspectExistingDatabase(path: string): number {
  const database = new Database(path, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    return validatedSchemaVersion(database, { allow_empty: true });
  } finally {
    database.close();
  }
}

async function applyMigration(
  database: Database.Database,
  migration: MigrationDefinition,
): Promise<void> {
  const sql = await readFile(migration.resource, 'utf8');
  database.transaction(() => {
    const expectedPriorVersion = migration.version - 1;
    const priorVersion = validatedSchemaVersion(database, { allow_empty: true });
    if (priorVersion !== expectedPriorVersion) {
      throw new Error(
        'Evidence database changed before migration '
        + migration.version
        + ': expected version '
        + expectedPriorVersion
        + ', found '
        + priorVersion,
      );
    }
    database.exec(sql);
    database.prepare(
      'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
    ).run(migration.version, migration.name, migration.applied_at);
    database.pragma('user_version = ' + migration.version);
    validatedSchemaVersion(database, { allow_empty: false });
  }).immediate();
}

export async function openEvidenceWriter(
  path: string,
  mode: EvidenceWriterMode = 'open-or-create',
  options: { verify: boolean } = { verify: true },
): Promise<Database.Database> {
  const exists = await pathExists(path);
  if (!exists && mode === 'existing') {
    throw new Error('Evidence database does not exist: ' + path);
  }
  if (exists) {
    const version = inspectExistingDatabase(path);
    if (version === 0 && mode === 'existing') {
      throw new Error('Evidence database is not initialized: ' + path);
    }
  } else await mkdir(dirname(path), { recursive: true });

  const database = new Database(path, { fileMustExist: exists || mode === 'existing' });
  try {
    const startingVersion = validatedSchemaVersion(database, { allow_empty: true });
    configureConnection(database);
    for (const migration of MIGRATIONS.slice(startingVersion)) {
      await applyMigration(database, migration);
      validatedSchemaVersion(database, { allow_empty: false });
    }
    database.pragma('journal_mode = WAL');
    if (options.verify) verifyIntegrity(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export async function openEvidenceReader(
  path: string,
  options: { verify?: boolean } = { verify: true },
): Promise<Database.Database> {
  if (!await pathExists(path)) {
    throw new Error('Evidence database does not exist: ' + path);
  }
  const database = new Database(path, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    validatedSchemaVersion(database, { allow_empty: false });
    database.pragma('foreign_keys = ON');
    database.pragma('busy_timeout = 5000');
    database.pragma('query_only = ON');
    if (options.verify !== false) verifyIntegrity(database);
    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

export function evidenceDatabaseReport(
  database: Database.Database,
): EvidenceDatabaseReport {
  verifyIntegrity(database);
  return {
    schema_version: validatedSchemaVersion(database, { allow_empty: false }),
    journal_mode: database.pragma('journal_mode', { simple: true }) as string,
    busy_timeout_ms: database.pragma('busy_timeout', { simple: true }) as number,
    foreign_keys: database.pragma('foreign_keys', { simple: true }) === 1,
    integrity: 'ok',
  };
}

export async function migrateEvidenceDatabase(
  path: string,
): Promise<EvidenceDatabaseReport> {
  const database = await openEvidenceWriter(path);
  try {
    return evidenceDatabaseReport(database);
  } finally {
    database.close();
  }
}
