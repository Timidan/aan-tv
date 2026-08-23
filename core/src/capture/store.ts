import type Database from 'better-sqlite3';

import type { CaptureAttempt } from '../contracts/index.js';
import {
  evidenceDatabaseReport,
  migrateEvidenceDatabase,
  openEvidenceReader,
  openEvidenceWriter,
} from '../evidence/database.js';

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
    options: {
      mode?: 'open-or-create' | 'existing';
      access?: 'writer' | 'reader';
    } = {},
  ): Promise<CaptureStore> {
    const mode = options.mode ?? 'open-or-create';
    if (options.access === 'reader') {
      if (mode !== 'existing') {
        throw new Error('Read-only capture access requires an existing database');
      }
      return new CaptureStore(await openEvidenceReader(path));
    }
    return new CaptureStore(await openEvidenceWriter(path, mode));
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
    return evidenceDatabaseReport(this.database);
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
  return migrateEvidenceDatabase(path);
}
