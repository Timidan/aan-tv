import { access, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import Database from 'better-sqlite3';

import type { CaptureAttempt } from '../contracts/index.js';

export interface StoredAttempt {
  attempt: CaptureAttempt;
  idempotency_key: string;
  raw_path: string;
  staging_path: string;
  report_sha256: string | null;
  inventory_sha256: string | null;
  updated_at: string;
}

export interface CaptureDatabaseReport {
  schema_version: number;
  journal_mode: string;
  busy_timeout_ms: number;
  foreign_keys: boolean;
  integrity: 'ok';
}

interface AttemptRow {
  attempt_id: string;
  idempotency_key: string;
  source_id: string;
  disposition: CaptureAttempt['disposition'];
  started_at: string;
  completed_at: string | null;
  evidence_cutoff_block: number | null;
  capability_contract_sha256: string | null;
  raw_path: string;
  staging_path: string;
  reason_codes_json: string;
  report_sha256: string | null;
  inventory_sha256: string | null;
  updated_at: string;
}

interface MigrationRow {
  version: number;
  name: string;
}

const CAPTURE_SCHEMA_VERSION = 1;
const CAPTURE_MIGRATION_NAME = 'capture-foundation';
const CAPTURE_MIGRATION_APPLIED_AT = '2026-08-23T00:00:00.000Z';

const INSERT_ATTEMPT = [
  'insert into source_attempts (',
  'attempt_id, idempotency_key, source_id, disposition,',
  'started_at, completed_at, evidence_cutoff_block,',
  'capability_contract_sha256, raw_path, staging_path, reason_codes_json,',
  'report_sha256, inventory_sha256, updated_at',
  ') values (?, ?, ?, \'running\', ?, null, null, null, ?, ?, \'[]\', null, null, ?)',
].join(' ');

const COMPLETE_ATTEMPT = [
  'update source_attempts',
  'set disposition = ?, completed_at = ?, evidence_cutoff_block = ?,',
  'capability_contract_sha256 = ?, reason_codes_json = ?,',
  'report_sha256 = ?, inventory_sha256 = ?, updated_at = ?',
  'where attempt_id = ? and disposition = \'running\'',
].join(' ');

export class CaptureStore {
  private constructor(private readonly database: Database.Database) {}

  static async open(
    path: string,
    options: { mode?: 'open-or-create' | 'existing' } = {},
  ): Promise<CaptureStore> {
    const mode = options.mode ?? 'open-or-create';
    if (mode === 'existing') {
      try {
        await access(path);
      } catch (error) {
        if (
          error !== null
          && typeof error === 'object'
          && 'code' in error
          && error.code === 'ENOENT'
        ) {
          throw new Error('Capture database does not exist: ' + path, { cause: error });
        }
        throw error;
      }
    } else {
      await mkdir(dirname(path), { recursive: true });
    }
    const database = new Database(path, { fileMustExist: mode === 'existing' });
    try {
      const currentVersion = database.pragma('user_version', { simple: true }) as number;
      if (currentVersion > CAPTURE_SCHEMA_VERSION) {
        throw new Error('Unsupported capture database version: ' + currentVersion);
      }

      database.pragma('journal_mode = WAL');
      database.pragma('synchronous = FULL');
      database.pragma('foreign_keys = ON');
      database.pragma('busy_timeout = 5000');

      if (currentVersion === 0 && mode === 'existing') {
        throw new Error('Capture database is not initialized: ' + path);
      }
      if (currentVersion === 0) {
        const migration = await readFile(
          new URL('../../migrations/0001_capture.sql', import.meta.url),
          'utf8',
        );
        database.transaction(() => {
          database.exec(migration);
          database.prepare(
            'insert into schema_migrations (version, name, applied_at) values (?, ?, ?)',
          ).run(
            CAPTURE_SCHEMA_VERSION,
            CAPTURE_MIGRATION_NAME,
            CAPTURE_MIGRATION_APPLIED_AT,
          );
          database.pragma('user_version = ' + CAPTURE_SCHEMA_VERSION);
        })();
      }

      const history = database.prepare(
        'select version, name from schema_migrations order by version asc',
      ).all() as MigrationRow[];
      if (
        history.length !== 1
        || history[0]?.version !== CAPTURE_SCHEMA_VERSION
        || history[0].name !== CAPTURE_MIGRATION_NAME
      ) {
        throw new Error(
          'Capture database migration history does not match version '
          + CAPTURE_SCHEMA_VERSION,
        );
      }
      return new CaptureStore(database);
    } catch (error) {
      database.close();
      throw error;
    }
  }

  findByIdempotencyKey(key: string): StoredAttempt | null {
    const row = this.database.prepare(
      'select * from source_attempts where idempotency_key = ?',
    ).get(key) as AttemptRow | undefined;
    return row ? this.toStored(row) : null;
  }

  findByAttemptId(attemptId: string): StoredAttempt | null {
    const row = this.database.prepare(
      'select * from source_attempts where attempt_id = ?',
    ).get(attemptId) as AttemptRow | undefined;
    return row ? this.toStored(row) : null;
  }

  listAttempts(): StoredAttempt[] {
    const rows = this.database.prepare(
      'select * from source_attempts order by started_at asc, attempt_id asc',
    ).all() as AttemptRow[];
    return rows.map((row) => this.toStored(row));
  }

  start(input: {
    attempt_id: string;
    idempotency_key: string;
    source_id: string;
    started_at: string;
    raw_path: string;
    staging_path: string;
  }): void {
    this.database.prepare(INSERT_ATTEMPT).run(
      input.attempt_id,
      input.idempotency_key,
      input.source_id,
      input.started_at,
      input.raw_path,
      input.staging_path,
      input.started_at,
    );
  }

  complete(
    attempt: CaptureAttempt,
    reportSha256: string | null,
    inventorySha256: string,
  ): void {
    if (attempt.disposition === 'running' || attempt.completed_at === null) {
      throw new Error('Terminal capture transition requires a completed attempt');
    }
    const updated = this.database.transaction(() => this.database.prepare(COMPLETE_ATTEMPT).run(
      attempt.disposition,
      attempt.completed_at,
      attempt.evidence_cutoff_block,
      attempt.capability_contract_sha256,
      JSON.stringify(attempt.reason_codes),
      reportSha256,
      inventorySha256,
      attempt.completed_at,
      attempt.attempt_id,
    ))();
    if (updated.changes !== 1) {
      throw new Error('Capture attempt state transition failed: ' + attempt.attempt_id);
    }
  }

  integrityCheck(): void {
    const integrity = this.database.pragma('integrity_check') as Array<{ integrity_check: string }>;
    if (integrity.length !== 1 || integrity[0]?.integrity_check !== 'ok') {
      throw new Error('SQLite integrity check failed');
    }
    const foreignKeys = this.database.pragma('foreign_key_check') as unknown[];
    if (foreignKeys.length > 0) throw new Error('SQLite foreign-key check failed');
  }

  report(): CaptureDatabaseReport {
    this.integrityCheck();
    return {
      schema_version: this.database.pragma('user_version', { simple: true }) as number,
      journal_mode: this.database.pragma('journal_mode', { simple: true }) as string,
      busy_timeout_ms: this.database.pragma('busy_timeout', { simple: true }) as number,
      foreign_keys: this.database.pragma('foreign_keys', { simple: true }) === 1,
      integrity: 'ok',
    };
  }

  close(): void {
    this.database.close();
  }

  private toStored(row: AttemptRow): StoredAttempt {
    return {
      idempotency_key: row.idempotency_key,
      raw_path: row.raw_path,
      staging_path: row.staging_path,
      report_sha256: row.report_sha256,
      inventory_sha256: row.inventory_sha256,
      updated_at: row.updated_at,
      attempt: {
        schema_version: 1,
        attempt_id: row.attempt_id,
        source_id: row.source_id,
        started_at: row.started_at,
        completed_at: row.completed_at,
        disposition: row.disposition,
        evidence_cutoff_block: row.evidence_cutoff_block,
        capability_contract_sha256: row.capability_contract_sha256,
        raw_root: row.raw_path,
        reason_codes: JSON.parse(row.reason_codes_json) as string[],
      },
    };
  }
}

export async function migrateCaptureDatabase(path: string): Promise<CaptureDatabaseReport> {
  const store = await CaptureStore.open(path);
  try {
    return store.report();
  } finally {
    store.close();
  }
}
