/** The live index. It can be rebuilt from the archive node: a new version is read into a new file. */
export const LIVE_VERSION = 2;

export const LIVE_SCHEMA = `
CREATE TABLE counter (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL) STRICT;
INSERT INTO counter VALUES (1, 0);
-- Blocks that were read, merged. A block outside every range was not read.
CREATE TABLE ranges (from_block INTEGER PRIMARY KEY, to_block INTEGER NOT NULL) STRICT;
-- Only blocks that hold something below.
CREATE TABLE blocks (block INTEGER PRIMARY KEY, hash TEXT NOT NULL, ts INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE messages (
  id TEXT PRIMARY KEY, rev INTEGER NOT NULL, block INTEGER NOT NULL, idx INTEGER NOT NULL, ts INTEGER NOT NULL,
  sender TEXT NOT NULL, recipient TEXT NOT NULL, entry TEXT NOT NULL, parent TEXT,
  method TEXT, interface TEXT, entry_id INTEGER,
  payload BLOB, payload_size INTEGER, value TEXT, gas_limit TEXT, -- all null when the block does not say what the message carried
  voucher TEXT, extrinsic TEXT,
  outcome TEXT NOT NULL, reason TEXT, waits INTEGER NOT NULL DEFAULT 0, end_block INTEGER,
  reply_id TEXT, reply_code TEXT, reply_payload BLOB, reply_size INTEGER, reply_value TEXT
) STRICT, WITHOUT ROWID;
-- Each of these holds every column a filter or a count reads, so neither has to visit the rows.
CREATE INDEX messages_rev ON messages(rev, block, entry, outcome, sender, recipient, method);
CREATE INDEX messages_time ON messages(block, idx, entry, outcome, sender, recipient, method);
CREATE INDEX messages_sender ON messages(sender, block, idx, entry, outcome, recipient, method);
CREATE INDEX messages_recipient ON messages(recipient, block, idx, entry, outcome, sender, method);
CREATE INDEX messages_parent ON messages(parent) WHERE parent IS NOT NULL;
CREATE INDEX messages_reply ON messages(reply_id) WHERE reply_id IS NOT NULL;
-- Waits, wakes and mailbox ends, for the steps of one message.
CREATE TABLE steps (message TEXT NOT NULL, block INTEGER NOT NULL, idx INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT, PRIMARY KEY (message, block, idx)) STRICT, WITHOUT ROWID;
CREATE TABLE activity (
  block INTEGER NOT NULL, idx INTEGER NOT NULL, rev INTEGER NOT NULL, ts INTEGER NOT NULL, kind TEXT NOT NULL,
  title TEXT NOT NULL, who TEXT, other TEXT, value TEXT, href TEXT, data TEXT, PRIMARY KEY (block, idx)
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX activity_rev ON activity(rev);
-- status_block is the block the status was seen at: an older sighting never replaces a newer one.
CREATE TABLE programs (id TEXT PRIMARY KEY, code_id TEXT, status TEXT NOT NULL, status_block INTEGER NOT NULL, inheritor TEXT, created_block INTEGER) STRICT, WITHOUT ROWID;
CREATE TABLE codes (id TEXT PRIMARY KEY, idl TEXT, label TEXT, checked_at INTEGER NOT NULL) STRICT, WITHOUT ROWID;
-- One row per service interface a code publishes. functions and events are JSON arrays sorted by name; an entry id is a position in one of them.
CREATE TABLE interfaces (id TEXT NOT NULL, code_id TEXT NOT NULL, service TEXT NOT NULL, functions TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]', PRIMARY KEY (id, code_id)) STRICT, WITHOUT ROWID;
-- Readings of chain state, one row per subject, replaced on each read. A failed read keeps the last good json.
CREATE TABLE facts (key TEXT PRIMARY KEY, block INTEGER, read_at INTEGER NOT NULL, ok INTEGER NOT NULL, error TEXT, json TEXT) STRICT, WITHOUT ROWID;
`;
