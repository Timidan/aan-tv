CREATE TABLE explorer_captures (
  id TEXT PRIMARY KEY,
  captured_at TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  raw_directory TEXT NOT NULL,
  derived_json TEXT NOT NULL CHECK(json_valid(derived_json))
) STRICT;
CREATE TABLE explorer_current (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  capture_id TEXT NOT NULL REFERENCES explorer_captures(id)
) STRICT;
CREATE TABLE explorer_records (
  capture_id TEXT NOT NULL REFERENCES explorer_captures(id),
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  block INTEGER,
  actor TEXT,
  recipient TEXT,
  search_text TEXT NOT NULL,
  body_json TEXT NOT NULL CHECK(json_valid(body_json)),
  PRIMARY KEY(capture_id, kind, id)
) STRICT;
CREATE INDEX explorer_records_time ON explorer_records(capture_id, ts DESC, kind, id);
CREATE INDEX explorer_records_kind_time ON explorer_records(capture_id, kind, ts DESC, id);
CREATE INDEX explorer_records_actor ON explorer_records(capture_id, actor, ts DESC);
CREATE INDEX explorer_records_recipient ON explorer_records(capture_id, recipient, ts DESC);
