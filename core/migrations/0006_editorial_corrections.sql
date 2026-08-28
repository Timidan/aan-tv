ALTER TABLE publication_artifacts RENAME TO publication_artifacts_v5;

CREATE TABLE publication_artifacts (
  publication_id TEXT NOT NULL,
  artifact_name TEXT NOT NULL CHECK (
    artifact_name IN (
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
FROM publication_artifacts_v5;

DROP TABLE publication_artifacts_v5;

CREATE TABLE editions (
  edition_id TEXT NOT NULL CHECK (
    length(edition_id) = 72
    AND substr(edition_id, 1, 8) = 'edition_'
    AND substr(edition_id, 9) NOT GLOB '*[^0-9a-f]*'
  ),
  publication_id TEXT NOT NULL,
  evidence_publication_id TEXT NOT NULL,
  slug TEXT NOT NULL CHECK (length(trim(slug)) > 0),
  content_sha256 TEXT NOT NULL CHECK (
    length(content_sha256) = 64
    AND content_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  source_sha256 TEXT NOT NULL CHECK (
    length(source_sha256) = 64
    AND source_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  approved_by TEXT NOT NULL CHECK (length(trim(approved_by)) > 0),
  approved_at TEXT NOT NULL,
  edition_json TEXT NOT NULL CHECK (json_valid(edition_json)),
  PRIMARY KEY (publication_id, edition_id),
  UNIQUE (publication_id, slug),
  FOREIGN KEY (publication_id) REFERENCES publications (publication_id) ON DELETE RESTRICT,
  FOREIGN KEY (evidence_publication_id) REFERENCES publications (publication_id) ON DELETE RESTRICT
);

CREATE INDEX editions_evidence_publication_idx
  ON editions (evidence_publication_id, slug, edition_id);

CREATE TABLE corrections (
  correction_id TEXT NOT NULL CHECK (
    length(correction_id) = 75
    AND substr(correction_id, 1, 11) = 'correction_'
    AND substr(correction_id, 12) NOT GLOB '*[^0-9a-f]*'
  ),
  publication_id TEXT NOT NULL,
  target_publication_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (
    reason IN ('data_error', 'method_error', 'editorial_error', 'source_revision', 'other')
  ),
  content_sha256 TEXT NOT NULL CHECK (
    length(content_sha256) = 64
    AND content_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  source_sha256 TEXT NOT NULL CHECK (
    length(source_sha256) = 64
    AND source_sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  dispute_case_id TEXT,
  approved_by TEXT NOT NULL CHECK (length(trim(approved_by)) > 0),
  approved_at TEXT NOT NULL,
  correction_json TEXT NOT NULL CHECK (json_valid(correction_json)),
  PRIMARY KEY (publication_id, correction_id),
  FOREIGN KEY (publication_id) REFERENCES publications (publication_id) ON DELETE RESTRICT,
  FOREIGN KEY (target_publication_id) REFERENCES publications (publication_id) ON DELETE RESTRICT,
  CHECK (
    dispute_case_id IS NULL
    OR (
      length(dispute_case_id) = 37
      AND substr(dispute_case_id, 1, 5) = 'case_'
      AND substr(dispute_case_id, 6) NOT GLOB '*[^0-9a-f]*'
    )
  )
);

CREATE INDEX corrections_target_publication_idx
  ON corrections (target_publication_id, correction_id);
