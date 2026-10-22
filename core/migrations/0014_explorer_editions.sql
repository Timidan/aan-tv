CREATE TABLE explorer_editions (
  capture_id TEXT PRIMARY KEY REFERENCES explorer_captures(id),
  number INTEGER NOT NULL,
  method TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  body_json TEXT NOT NULL CHECK(json_valid(body_json))
) STRICT;
