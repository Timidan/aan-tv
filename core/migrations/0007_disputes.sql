CREATE TABLE dispute_receipts (
  receipt_storage_key TEXT PRIMARY KEY CHECK (
    length(receipt_storage_key) = 64
    AND receipt_storage_key NOT GLOB '*[^0-9a-f]*'
  ),
  state TEXT NOT NULL CHECK (state IN ('received', 'triaged', 'rejected', 'expired', 'closed')),
  received_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  public_case_id TEXT,
  ingested_at TEXT NOT NULL,
  CHECK (
    public_case_id IS NULL
    OR (
      length(public_case_id) = 37
      AND substr(public_case_id, 1, 5) = 'case_'
      AND substr(public_case_id, 6) NOT GLOB '*[^0-9a-f]*'
    )
  )
);

CREATE TABLE disputes_public (
  public_case_id TEXT PRIMARY KEY CHECK (
    length(public_case_id) = 37
    AND substr(public_case_id, 1, 5) = 'case_'
    AND substr(public_case_id, 6) NOT GLOB '*[^0-9a-f]*'
  ),
  receipt_storage_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('open', 'under_review', 'resolved', 'closed')),
  target_kind TEXT NOT NULL CHECK (
    target_kind IN ('publication', 'agent', 'trace', 'observation')
  ),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (
    reason IN ('incorrect_fact', 'missing_context', 'identity_declaration', 'source_coverage', 'other')
  ),
  opened_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT,
  correction_publication_id TEXT,
  case_json TEXT NOT NULL CHECK (json_valid(case_json)),
  ingested_at TEXT NOT NULL,
  FOREIGN KEY (receipt_storage_key)
    REFERENCES dispute_receipts (receipt_storage_key) ON DELETE RESTRICT,
  CHECK (
    correction_publication_id IS NULL
    OR (
      length(correction_publication_id) = 68
      AND substr(correction_publication_id, 1, 4) = 'pub_'
      AND substr(correction_publication_id, 5) NOT GLOB '*[^0-9a-f]*'
    )
  ),
  CHECK (
    (state = 'closed' AND closed_at IS NOT NULL)
    OR (state != 'closed' AND closed_at IS NULL)
  )
);

CREATE INDEX disputes_public_target_idx
  ON disputes_public (target_kind, target_id, public_case_id);

CREATE INDEX dispute_receipts_state_idx
  ON dispute_receipts (state, updated_at, receipt_storage_key);
