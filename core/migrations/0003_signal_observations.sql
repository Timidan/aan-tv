CREATE TABLE observation_runs (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL CHECK (
    length(semantic_sha256) = 64
    AND semantic_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  observation_input_sha256 TEXT NOT NULL CHECK (
    length(observation_input_sha256) = 64
    AND observation_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_input_sha256 TEXT NOT NULL CHECK (
    length(normalization_input_sha256) = 64
    AND normalization_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  identity_input_sha256 TEXT NOT NULL CHECK (
    length(identity_input_sha256) = 64
    AND identity_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  capability_contract_sha256 TEXT NOT NULL CHECK (
    length(capability_contract_sha256) = 64
    AND capability_contract_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  coverage_contract_sha256 TEXT NOT NULL CHECK (
    length(coverage_contract_sha256) = 64
    AND coverage_contract_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  observation_method_version TEXT NOT NULL CHECK (
    length(trim(observation_method_version)) > 0
  ),
  method_config_sha256 TEXT NOT NULL CHECK (
    length(method_config_sha256) = 64
    AND method_config_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  evidence_cutoff_block INTEGER NOT NULL CHECK (evidence_cutoff_block >= 0),
  cutoff_at TEXT NOT NULL,
  current_start_at TEXT NOT NULL,
  current_end_at TEXT NOT NULL,
  previous_start_at TEXT NOT NULL,
  previous_end_at TEXT NOT NULL,
  signals_sha256 TEXT NOT NULL CHECK (
    length(signals_sha256) = 64
    AND signals_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  network_snapshot_sha256 TEXT NOT NULL CHECK (
    length(network_snapshot_sha256) = 64
    AND network_snapshot_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  artifact_json TEXT NOT NULL CHECK (json_valid(artifact_json)),
  PRIMARY KEY (attempt_id, semantic_sha256),
  UNIQUE (attempt_id, observation_input_sha256, observation_method_version),
  CHECK (
    previous_start_at < previous_end_at
    AND previous_end_at = current_start_at
    AND current_start_at < current_end_at
    AND current_end_at = cutoff_at
  ),
  FOREIGN KEY (attempt_id) REFERENCES source_attempts (attempt_id) ON DELETE RESTRICT
);

CREATE TABLE observation_values (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  signal_id TEXT NOT NULL CHECK (
    length(signal_id) = 71
    AND substr(signal_id, 1, 7) = 'signal_'
    AND substr(signal_id, 8) NOT GLOB '*[^0-9a-f]*'
  ),
  signal_sha256 TEXT NOT NULL CHECK (
    length(signal_sha256) = 64
    AND signal_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  family TEXT NOT NULL CHECK (family IN (
    'population',
    'activity',
    'connectivity',
    'expression',
    'momentum'
  )),
  signal_key TEXT NOT NULL CHECK (length(trim(signal_key)) > 0),
  lens_key TEXT NOT NULL CHECK (length(trim(lens_key)) > 0),
  scope_kind TEXT NOT NULL CHECK (length(trim(scope_kind)) > 0),
  availability_state TEXT NOT NULL CHECK (
    availability_state IN ('measured', 'unavailable')
  ),
  reason_code TEXT,
  signal_json TEXT NOT NULL CHECK (json_valid(signal_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, signal_id),
  UNIQUE (
    attempt_id,
    semantic_sha256,
    family,
    signal_key,
    lens_key,
    scope_kind
  ),
  CHECK (
    (availability_state = 'measured' AND reason_code IS NULL)
    OR
    (
      availability_state = 'unavailable'
      AND reason_code IS NOT NULL
      AND length(trim(reason_code)) > 0
    )
  ),
  FOREIGN KEY (attempt_id, semantic_sha256)
    REFERENCES observation_runs (attempt_id, semantic_sha256) ON DELETE CASCADE
);

CREATE INDEX observation_values_family_idx
  ON observation_values (attempt_id, semantic_sha256, family, scope_kind, signal_id);
