CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_attempts (
  attempt_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  source_id TEXT NOT NULL,
  disposition TEXT NOT NULL CHECK (
    disposition IN ('running', 'captured', 'withheld', 'failed')
  ),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  evidence_cutoff_block INTEGER,
  capability_contract_sha256 TEXT,
  raw_path TEXT NOT NULL,
  staging_path TEXT NOT NULL,
  reason_codes_json TEXT NOT NULL,
  report_sha256 TEXT,
  inventory_sha256 TEXT,
  updated_at TEXT NOT NULL,
  CHECK (
    (disposition = 'running' AND completed_at IS NULL AND inventory_sha256 IS NULL)
    OR
    (disposition != 'running' AND completed_at IS NOT NULL AND inventory_sha256 IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS source_attempts_disposition_idx
  ON source_attempts (disposition, updated_at);
