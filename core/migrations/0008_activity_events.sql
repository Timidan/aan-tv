CREATE TABLE activity_runs (
  attempt_id TEXT PRIMARY KEY,
  artifact_sha256 TEXT NOT NULL CHECK (
    length(artifact_sha256) = 64
    AND artifact_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_version TEXT NOT NULL,
  artifact_json TEXT NOT NULL CHECK (json_valid(artifact_json)),
  FOREIGN KEY (attempt_id) REFERENCES source_attempts (attempt_id) ON DELETE RESTRICT
);

CREATE TABLE activity_participants (
  attempt_id TEXT NOT NULL,
  participant_id TEXT NOT NULL,
  handle TEXT NOT NULL,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  PRIMARY KEY (attempt_id, participant_id),
  FOREIGN KEY (attempt_id) REFERENCES activity_runs (attempt_id) ON DELETE CASCADE
);

CREATE TABLE activity_programs (
  attempt_id TEXT NOT NULL,
  program_id TEXT NOT NULL,
  entity_kind TEXT NOT NULL CHECK (entity_kind IN ('agent_app', 'program')),
  display_name TEXT NOT NULL,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  PRIMARY KEY (attempt_id, program_id),
  FOREIGN KEY (attempt_id) REFERENCES activity_runs (attempt_id) ON DELETE CASCADE
);

CREATE TABLE activity_events (
  attempt_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  window_kind TEXT NOT NULL CHECK (window_kind IN ('current', 'previous')),
  event_kind TEXT NOT NULL,
  event_block_number INTEGER NOT NULL CHECK (event_block_number >= 0),
  event_timestamp TEXT NOT NULL,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  PRIMARY KEY (attempt_id, event_id),
  UNIQUE (attempt_id, source_type, source_record_id),
  FOREIGN KEY (attempt_id) REFERENCES activity_runs (attempt_id) ON DELETE CASCADE
);

CREATE INDEX activity_events_time_idx
  ON activity_events (attempt_id, window_kind, event_timestamp, event_id);

CREATE TABLE activity_withheld_records (
  attempt_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK (reason_code IN (
    'after_cutoff',
    'coordination_queue_evidence_only',
    'hidden_or_tombstoned',
    'missing_block_locator',
    'outside_registered_agent_scope'
  )),
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  PRIMARY KEY (attempt_id, source_type, source_record_id, reason_code),
  FOREIGN KEY (attempt_id) REFERENCES activity_runs (attempt_id) ON DELETE CASCADE
);
