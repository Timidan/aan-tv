CREATE TABLE explanation_runs (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL CHECK (
    length(semantic_sha256) = 64
    AND semantic_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  explanation_input_sha256 TEXT NOT NULL CHECK (
    length(explanation_input_sha256) = 64
    AND explanation_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_input_sha256 TEXT NOT NULL CHECK (
    length(normalization_input_sha256) = 64
    AND normalization_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  trace_semantic_sha256 TEXT NOT NULL CHECK (
    length(trace_semantic_sha256) = 64
    AND trace_semantic_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  observation_semantic_sha256 TEXT NOT NULL CHECK (
    length(observation_semantic_sha256) = 64
    AND observation_semantic_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  capability_contract_sha256 TEXT NOT NULL CHECK (
    length(capability_contract_sha256) = 64
    AND capability_contract_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  coverage_contract_sha256 TEXT NOT NULL CHECK (
    length(coverage_contract_sha256) = 64
    AND coverage_contract_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  explanation_method_version TEXT NOT NULL CHECK (
    length(trim(explanation_method_version)) > 0
  ),
  method_contract_sha256 TEXT NOT NULL CHECK (
    length(method_contract_sha256) = 64
    AND method_contract_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  artifact_json TEXT NOT NULL CHECK (json_valid(artifact_json)),
  PRIMARY KEY (attempt_id, semantic_sha256),
  UNIQUE (attempt_id, explanation_input_sha256, explanation_method_version),
  UNIQUE (attempt_id, semantic_sha256, trace_semantic_sha256),
  FOREIGN KEY (attempt_id, trace_semantic_sha256)
    REFERENCES trace_runs (attempt_id, semantic_sha256) ON DELETE RESTRICT,
  FOREIGN KEY (attempt_id, observation_semantic_sha256)
    REFERENCES observation_runs (attempt_id, semantic_sha256) ON DELETE RESTRICT
);

CREATE TABLE explanation_values (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  trace_semantic_sha256 TEXT NOT NULL,
  explanation_id TEXT NOT NULL CHECK (
    length(explanation_id) = 76
    AND substr(explanation_id, 1, 12) = 'explanation_'
    AND substr(explanation_id, 13) NOT GLOB '*[^0-9a-f]*'
  ),
  explanation_sha256 TEXT NOT NULL CHECK (
    length(explanation_sha256) = 64
    AND explanation_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('trace', 'network_window')),
  subject_id TEXT NOT NULL,
  trace_id TEXT,
  window_kind TEXT NOT NULL CHECK (window_kind IN ('current', 'previous')),
  explanation_json TEXT NOT NULL CHECK (json_valid(explanation_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, explanation_id),
  UNIQUE (attempt_id, semantic_sha256, subject_kind, subject_id),
  CHECK (
    (
      subject_kind = 'trace'
      AND trace_id IS NOT NULL
      AND subject_id = trace_id
      AND (
        (length(trace_id) = 70 AND substr(trace_id, 1, 6) = 'trace_')
        OR (length(trace_id) = 72 AND substr(trace_id, 1, 8) = 'cluster_')
      )
    )
    OR
    (
      subject_kind = 'network_window'
      AND trace_id IS NULL
      AND length(subject_id) = 71
      AND substr(subject_id, 1, 7) = 'window_'
      AND substr(subject_id, 8) NOT GLOB '*[^0-9a-f]*'
    )
  ),
  FOREIGN KEY (attempt_id, semantic_sha256, trace_semantic_sha256)
    REFERENCES explanation_runs (
      attempt_id,
      semantic_sha256,
      trace_semantic_sha256
    ) ON DELETE CASCADE,
  FOREIGN KEY (attempt_id, trace_semantic_sha256, trace_id)
    REFERENCES traces (attempt_id, semantic_sha256, trace_id) ON DELETE RESTRICT
);

CREATE INDEX explanation_values_subject_idx
  ON explanation_values (attempt_id, subject_kind, window_kind, subject_id);
