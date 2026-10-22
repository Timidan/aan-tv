DROP INDEX IF EXISTS explorer_records_visible;
CREATE INDEX explorer_records_visible ON explorer_records(capture_id, kind, ts DESC, id)
WHERE coalesce(json_extract(body_json, '$.hidden'), 0) = 0 AND coalesce(json_extract(body_json, '$.tombstoned'), 0) = 0;
