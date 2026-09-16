CREATE TABLE chain_networks (
  genesis_hash TEXT PRIMARY KEY CHECK (genesis_hash GLOB '0x*'),
  chain_name TEXT NOT NULL CHECK (length(trim(chain_name)) > 0),
  rpc_url TEXT NOT NULL CHECK (rpc_url GLOB 'ws://*' OR rpc_url GLOB 'wss://*'),
  first_seen_at TEXT NOT NULL
);

CREATE TABLE chain_capture_runs (
  run_id TEXT PRIMARY KEY,
  genesis_hash TEXT NOT NULL REFERENCES chain_networks(genesis_hash) ON DELETE RESTRICT,
  rpc_url TEXT NOT NULL,
  requested_from_block INTEGER NOT NULL CHECK (requested_from_block >= 0),
  requested_to_block INTEGER NOT NULL CHECK (requested_to_block >= requested_from_block),
  started_at TEXT NOT NULL,
  completed_at TEXT NOT NULL
);

CREATE TABLE chain_capture_ranges (
  range_id INTEGER PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES chain_capture_runs(run_id) ON DELETE RESTRICT,
  from_block INTEGER NOT NULL CHECK (from_block >= 0),
  to_block INTEGER NOT NULL CHECK (to_block >= from_block),
  state TEXT NOT NULL CHECK (state IN ('indexed', 'gap')),
  error TEXT,
  CHECK ((state = 'indexed' AND error IS NULL) OR (state = 'gap' AND error IS NOT NULL)),
  UNIQUE (run_id, from_block, to_block)
);

CREATE TABLE chain_blocks (
  block_hash TEXT PRIMARY KEY CHECK (block_hash GLOB '0x*'),
  genesis_hash TEXT NOT NULL REFERENCES chain_networks(genesis_hash) ON DELETE RESTRICT,
  block_number INTEGER NOT NULL CHECK (block_number >= 0),
  block_time_iso TEXT,
  spec_version INTEGER NOT NULL CHECK (spec_version >= 0),
  metadata_sha256 TEXT NOT NULL CHECK (length(metadata_sha256) = 64 AND metadata_sha256 NOT GLOB '*[^0-9a-f]*'),
  captured_at TEXT NOT NULL,
  UNIQUE (genesis_hash, block_number)
);

CREATE TABLE chain_extrinsics (
  block_hash TEXT NOT NULL REFERENCES chain_blocks(block_hash) ON DELETE RESTRICT,
  extrinsic_index INTEGER NOT NULL CHECK (extrinsic_index >= 0),
  extrinsic_json TEXT NOT NULL,
  PRIMARY KEY (block_hash, extrinsic_index)
);

CREATE TABLE chain_events (
  event_id TEXT PRIMARY KEY,
  block_hash TEXT NOT NULL REFERENCES chain_blocks(block_hash) ON DELETE RESTRICT,
  event_index INTEGER NOT NULL CHECK (event_index >= 0),
  phase_json TEXT NOT NULL,
  pallet TEXT NOT NULL,
  event_name TEXT NOT NULL,
  event_json TEXT NOT NULL,
  protocol_message_id TEXT,
  UNIQUE (block_hash, event_index)
);

CREATE INDEX chain_capture_ranges_run_range ON chain_capture_ranges (run_id, from_block, to_block);
CREATE INDEX chain_events_block_event ON chain_events (block_hash, event_index);
CREATE INDEX chain_events_message_id ON chain_events (protocol_message_id) WHERE protocol_message_id IS NOT NULL;
CREATE INDEX chain_blocks_network_number ON chain_blocks (genesis_hash, block_number DESC);
