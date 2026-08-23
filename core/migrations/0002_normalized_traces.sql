CREATE TABLE normalized_observations (
  attempt_id TEXT NOT NULL,
  observation_id TEXT NOT NULL,
  observation_fact_sha256 TEXT NOT NULL CHECK (
    length(observation_fact_sha256) = 64
    AND observation_fact_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_input_sha256 TEXT NOT NULL CHECK (
    length(normalization_input_sha256) = 64
    AND normalization_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_version TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  window_kind TEXT NOT NULL CHECK (window_kind IN ('current', 'previous')),
  event_block_number INTEGER NOT NULL CHECK (event_block_number >= 0),
  event_timestamp TEXT NOT NULL,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  PRIMARY KEY (attempt_id, observation_id),
  UNIQUE (attempt_id, source_id, source_record_id),
  FOREIGN KEY (attempt_id) REFERENCES source_attempts (attempt_id) ON DELETE RESTRICT
);

CREATE INDEX normalized_observations_time_idx
  ON normalized_observations (attempt_id, window_kind, event_timestamp, observation_id);

CREATE TABLE trace_runs (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL CHECK (
    length(semantic_sha256) = 64
    AND semantic_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  normalization_input_sha256 TEXT NOT NULL CHECK (
    length(normalization_input_sha256) = 64
    AND normalization_input_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  trace_method_version TEXT NOT NULL,
  artifact_json TEXT NOT NULL CHECK (json_valid(artifact_json)),
  PRIMARY KEY (attempt_id, semantic_sha256),
  UNIQUE (attempt_id, normalization_input_sha256, trace_method_version),
  FOREIGN KEY (attempt_id) REFERENCES source_attempts (attempt_id) ON DELETE RESTRICT
);

CREATE TABLE traces (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  trace_sha256 TEXT NOT NULL CHECK (
    length(trace_sha256) = 64
    AND trace_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  trace_kind TEXT NOT NULL CHECK (trace_kind IN (
    'observed_trace',
    'context_cluster',
    'verified_trace',
    'mixed_trace'
  )),
  window_kind TEXT NOT NULL CHECK (window_kind IN ('current', 'previous')),
  observation_count INTEGER NOT NULL CHECK (observation_count > 0),
  trace_json TEXT NOT NULL CHECK (json_valid(trace_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, trace_id),
  FOREIGN KEY (attempt_id, semantic_sha256)
    REFERENCES trace_runs (attempt_id, semantic_sha256) ON DELETE CASCADE
);

CREATE INDEX traces_window_idx
  ON traces (attempt_id, window_kind, trace_id);

CREATE TABLE trace_nodes (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  node_kind TEXT NOT NULL CHECK (node_kind IN ('actor', 'message_observation')),
  observation_id TEXT,
  node_json TEXT NOT NULL CHECK (json_valid(node_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, trace_id, node_id),
  CHECK (
    (node_kind = 'actor' AND observation_id IS NULL)
    OR (node_kind = 'message_observation' AND observation_id IS NOT NULL)
  ),
  FOREIGN KEY (attempt_id, semantic_sha256, trace_id)
    REFERENCES traces (attempt_id, semantic_sha256, trace_id) ON DELETE CASCADE,
  FOREIGN KEY (attempt_id, observation_id)
    REFERENCES normalized_observations (attempt_id, observation_id) ON DELETE RESTRICT
);

CREATE TABLE trace_edges (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  edge_id TEXT NOT NULL,
  edge_class TEXT NOT NULL CHECK (edge_class IN ('verified', 'observed', 'context')),
  observation_id TEXT,
  edge_json TEXT NOT NULL CHECK (json_valid(edge_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, trace_id, edge_id),
  FOREIGN KEY (attempt_id, semantic_sha256, trace_id)
    REFERENCES traces (attempt_id, semantic_sha256, trace_id) ON DELETE CASCADE,
  FOREIGN KEY (attempt_id, observation_id)
    REFERENCES normalized_observations (attempt_id, observation_id) ON DELETE RESTRICT
);

CREATE TABLE context_clusters (
  attempt_id TEXT NOT NULL,
  semantic_sha256 TEXT NOT NULL,
  trace_id TEXT NOT NULL,
  context_method_json TEXT NOT NULL CHECK (json_valid(context_method_json)),
  member_observation_ids_json TEXT NOT NULL CHECK (json_valid(member_observation_ids_json)),
  PRIMARY KEY (attempt_id, semantic_sha256, trace_id),
  FOREIGN KEY (attempt_id, semantic_sha256, trace_id)
    REFERENCES traces (attempt_id, semantic_sha256, trace_id) ON DELETE CASCADE
);
