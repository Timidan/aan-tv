ALTER TABLE publication_artifacts RENAME TO publication_artifacts_v8;

CREATE TABLE publication_artifacts (
  publication_id TEXT NOT NULL,
  artifact_name TEXT NOT NULL CHECK (
    artifact_name IN (
      'activity',
      'normalization',
      'traces',
      'observations',
      'explanations',
      'editions',
      'corrections'
    )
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

INSERT INTO publication_artifacts (
  publication_id,
  artifact_name,
  artifact_path,
  artifact_sha256
)
SELECT
  publication_id,
  artifact_name,
  artifact_path,
  artifact_sha256
FROM publication_artifacts_v8;

DROP TABLE publication_artifacts_v8;
