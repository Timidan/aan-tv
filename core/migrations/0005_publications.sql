CREATE TABLE publications (
  publication_id TEXT PRIMARY KEY CHECK (
    length(publication_id) = 68
    AND substr(publication_id, 1, 4) = 'pub_'
    AND substr(publication_id, 5) NOT GLOB '*[^0-9a-f]*'
  ),
  attempt_id TEXT NOT NULL,
  core_sha256 TEXT NOT NULL UNIQUE CHECK (
    length(core_sha256) = 64
    AND core_sha256 NOT GLOB '*[^0-9a-f]*'
    AND publication_id = 'pub_' || core_sha256
  ),
  input_pack_sha256 TEXT NOT NULL CHECK (
    length(input_pack_sha256) = 64
    AND input_pack_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  method_release_sha256 TEXT NOT NULL CHECK (
    length(method_release_sha256) = 64
    AND method_release_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  publication_path TEXT NOT NULL UNIQUE CHECK (length(trim(publication_path)) > 0),
  publisher_id TEXT NOT NULL CHECK (length(trim(publisher_id)) > 0),
  key_id TEXT NOT NULL CHECK (length(trim(key_id)) > 0),
  release_created_at TEXT NOT NULL,
  release_promoted_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state = 'verified'),
  FOREIGN KEY (attempt_id) REFERENCES source_attempts (attempt_id) ON DELETE RESTRICT
);

CREATE TABLE publication_artifacts (
  publication_id TEXT NOT NULL,
  artifact_name TEXT NOT NULL CHECK (
    artifact_name IN ('normalization', 'traces', 'observations', 'explanations')
  ),
  artifact_path TEXT NOT NULL CHECK (length(trim(artifact_path)) > 0),
  artifact_sha256 TEXT NOT NULL CHECK (
    length(artifact_sha256) = 64
    AND artifact_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  PRIMARY KEY (publication_id, artifact_name),
  UNIQUE (publication_id, artifact_path),
  FOREIGN KEY (publication_id) REFERENCES publications (publication_id) ON DELETE RESTRICT
);

CREATE INDEX publications_attempt_idx ON publications (attempt_id, release_created_at);
