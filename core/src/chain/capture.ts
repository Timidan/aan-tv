import { createHash } from 'node:crypto';

import { ApiPromise, WsProvider } from '@polkadot/api';

import { openEvidenceWriter } from '../evidence/database.js';

const DEFAULT_RPC = 'wss://archive-rpc.vara.network';

export interface CaptureChainRangeInput {
  database_path: string;
  from_block: number;
  to_block: number;
  rpc_url?: string;
  /** Specific blocks inside [from_block, to_block] to record, ascending; the span may then exceed 1,000 blocks. */
  blocks?: number[];
}

export interface ChainCaptureReport {
  run_id: string;
  genesis_hash: string;
  chain_name: string;
  requested: { from_block: number; to_block: number };
  indexed_ranges: Array<{ from_block: number; to_block: number }>;
  gaps: Array<{ from_block: number; to_block: number; error: string }>;
}

interface Range {
  from_block: number;
  to_block: number;
  error?: string;
}

function isoNow(): string { return new Date().toISOString(); }

function sha256(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex');
}

function json(value: unknown): string { return JSON.stringify(value); }

export function decodeExtrinsicCall(registry: ApiPromise['registry'], hex: unknown): { call_json: string | null; decode_reason: string | null } {
  try {
    if (typeof hex !== 'string' || !/^0x(?:[a-f0-9]{2})+$/i.test(hex)) throw new Error('Stored extrinsic is not hex');
    const call = registry.createType('Extrinsic', hex).method;
    const args = Object.fromEntries(Object.keys(call.argsDef).map((name, index) => [name, call.args[index]!.toPrimitive(true)]));
    return { call_json: JSON.stringify({ pallet: call.section, method: call.method, args }, (_key, value: unknown) => typeof value === 'number' ? String(value) : value), decode_reason: null };
  } catch (error) {
    return { call_json: null, decode_reason: 'Call decode failed: ' + (error instanceof Error ? error.message : String(error)).slice(0, 200) };
  }
}

function validateInput(input: CaptureChainRangeInput): Omit<Required<CaptureChainRangeInput>, 'blocks'> & { blocks?: number[] } {
  if (!Number.isSafeInteger(input.from_block) || input.from_block < 0
    || !Number.isSafeInteger(input.to_block) || input.to_block < input.from_block) {
    throw new Error('Chain capture block range is invalid');
  }
  if (input.blocks) {
    if (!input.blocks.length || input.blocks.length > 1000
      || input.blocks.some((block, index) => !Number.isSafeInteger(block) || block < input.from_block || block > input.to_block || (index > 0 && block <= input.blocks![index - 1]!))) {
      throw new Error('Chain capture block list must be ascending, unique, inside the range and at most 1,000 blocks');
    }
  } else if (input.to_block - input.from_block > 999) {
    throw new Error('Chain capture is limited to 1,000 blocks per run');
  }
  const rpc_url = input.rpc_url ?? DEFAULT_RPC;
  let parsed: URL;
  try { parsed = new URL(rpc_url); } catch { throw new Error('Chain capture RPC URL is invalid'); }
  if (!['ws:', 'wss:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Chain capture RPC URL must be a WebSocket URL');
  }
  return { ...input, rpc_url };
}

function appendRange(ranges: Range[], block: number, error?: string): void {
  const prior = ranges.at(-1);
  if (prior && prior.to_block + 1 === block && prior.error === error) {
    prior.to_block = block;
  } else ranges.push({ from_block: block, to_block: block, ...(error ? { error } : {}) });
}

function messageId(event: { section: string; method: string; meta: { fields: unknown }; data: { toArray: () => unknown[] } }): string | null {
  const fields = Array.from(event.meta.fields as Iterable<{ name?: unknown }>);
  const values = event.data.toArray();
  for (let index = 0; index < fields.length; index += 1) {
    const name = String(fields[index]?.name ?? '').replace(/^Option<|>$/g, '').toLowerCase();
    if (/message.*id|message_id/.test(name) || (name === 'id' && event.section === 'gear' && event.method === 'MessageQueued')) {
      const value = values[index] as { toHex?: () => string; toString: () => string } | undefined;
      if (value) return typeof value.toHex === 'function' ? value.toHex() : value.toString();
    }
  }
  for (const value of event.data.toArray()) {
    const candidate = (value as { toJSON?: () => unknown }).toJSON?.();
    if (candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate)) {
      const message = candidate as Record<string, unknown>;
      if (typeof message.id === 'string'
        && typeof message.source === 'string'
        && typeof message.destination === 'string'
        && Object.hasOwn(message, 'payload')) return message.id;
    }
  }
  return null;
}

function blockTime(value: { toString: () => string }): string | null {
  const milliseconds = Number(value.toString());
  return Number.isSafeInteger(milliseconds) && milliseconds >= 0 ? new Date(milliseconds).toISOString() : null;
}

export async function captureChainRange(input: CaptureChainRangeInput): Promise<ChainCaptureReport> {
  const options = validateInput(input);
  const started_at = isoNow();
  // The database first: opening it runs the integrity check, which on a large database outlasts an idle RPC connection.
  const database = await openEvidenceWriter(options.database_path, 'existing');
  const provider = new WsProvider(options.rpc_url);
  let api: ApiPromise;
  // @polkadot/api's WsProvider declaration is not exact-optional-property compatible.
  try { api = await ApiPromise.create({ provider: provider as never }); } catch (error) { database.close(); throw error; }
  try {
    const genesis_hash = api.genesisHash.toHex();
    const chain_name = (await api.rpc.system.chain()).toString();
    const finalizedHead = await api.rpc.chain.getFinalizedHead();
    const finalizedHeader = await api.rpc.chain.getHeader(finalizedHead);
    if (options.to_block > Number(finalizedHeader.number.toString())) {
      throw new Error('Chain capture range extends beyond the finalized head');
    }
    const run_id = sha256([genesis_hash, options.rpc_url, options.from_block, options.to_block, started_at].join('\0'));
    const ranges: Range[] = [];
    const insertBlock = database.prepare([
      'insert into chain_blocks (block_hash, genesis_hash, block_number, block_time_iso, spec_version, metadata_sha256, captured_at)',
      'values (?, ?, ?, ?, ?, ?, ?)',
      'on conflict(block_hash) do update set captured_at = excluded.captured_at',
    ].join(' '));
    const insertExtrinsic = database.prepare([
      'insert into chain_extrinsics (block_hash, extrinsic_index, extrinsic_json, call_json, decode_reason) values (?, ?, ?, ?, ?)',
      'on conflict(block_hash, extrinsic_index) do update set call_json = excluded.call_json, decode_reason = excluded.decode_reason',
    ].join(' '));
    const insertEvent = database.prepare([
      'insert into chain_events (event_id, block_hash, event_index, phase_json, pallet, event_name, event_json, protocol_message_id)',
      'values (?, ?, ?, ?, ?, ?, ?, ?)',
      'on conflict(block_hash, event_index) do update set protocol_message_id = coalesce(chain_events.protocol_message_id, excluded.protocol_message_id)',
    ].join(' '));

    database.prepare([
      'insert into chain_networks (genesis_hash, chain_name, rpc_url, first_seen_at) values (?, ?, ?, ?)',
      'on conflict(genesis_hash) do nothing',
    ].join(' ')).run(genesis_hash, chain_name, options.rpc_url, started_at);

    const numbers = options.blocks ?? Array.from({ length: options.to_block - options.from_block + 1 }, (_, i) => options.from_block + i);
    for (const number of numbers) {
      try {
        const hash = (await api.rpc.chain.getBlockHash(number)).toHex();
        if (hash === '0x') throw new Error('RPC did not return a block hash');
        const [apiAt, signedBlock, runtime, metadata] = await Promise.all([
          api.at(hash),
          api.rpc.chain.getBlock(hash),
          api.rpc.state.getRuntimeVersion(hash),
          api.rpc.state.getMetadata(hash),
        ]);
        if (Number(signedBlock.block.header.number.toString()) !== number) {
          throw new Error('RPC returned a block with an unexpected number');
        }
        const eventsQuery = apiAt.query.system?.events;
        const timestampQuery = apiAt.query.timestamp?.now;
        if (!eventsQuery || !timestampQuery) throw new Error('Runtime metadata did not expose System.Events or Timestamp.Now');
        const [events, timestamp] = await Promise.all([
          eventsQuery(),
          timestampQuery(),
        ]);
        const retained = new Map((database.prepare('SELECT extrinsic_index, extrinsic_json, call_json FROM chain_extrinsics WHERE block_hash=?').all(hash) as { extrinsic_index: number; extrinsic_json: string; call_json: string | null }[]).map(row => [row.extrinsic_index, row]));
        const captured_at = isoNow();
        database.transaction(() => {
          insertBlock.run(
            hash,
            genesis_hash,
            number,
            blockTime(timestamp),
            Number(runtime.specVersion.toString()),
            sha256(metadata.toU8a()),
            captured_at,
          );
          signedBlock.block.extrinsics.forEach((extrinsic, index) => {
            const prior = retained.get(index), data = prior ? JSON.parse(prior.extrinsic_json) as unknown : extrinsic.toJSON();
            const decoded = prior?.call_json ? { call_json: prior.call_json, decode_reason: null } : decodeExtrinsicCall(apiAt.registry, data);
            insertExtrinsic.run(hash, index, json(data), decoded.call_json, decoded.decode_reason);
          });
          (events as unknown as Array<{ event: { section: string; method: string; data: { toJSON: () => unknown; toArray: () => unknown[] }; meta: { fields: unknown } }; phase: { toJSON: () => unknown } }>).forEach((record, index) => {
            const event = record.event;
            insertEvent.run(
              'chain_' + hash.slice(2) + '_' + index,
              hash,
              index,
              json(record.phase.toJSON()),
              event.section,
              event.method,
              json(event.data.toJSON()),
              messageId(event),
            );
          });
        })();
        appendRange(ranges, number);
      } catch (error) {
        appendRange(ranges, number, error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500));
      }
    }
    const completed_at = isoNow();
    database.transaction(() => {
      database.prepare([
        'insert into chain_capture_runs (run_id, genesis_hash, rpc_url, requested_from_block, requested_to_block, started_at, completed_at)',
        'values (?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(run_id, genesis_hash, options.rpc_url, options.from_block, options.to_block, started_at, completed_at);
      const insertRange = database.prepare([
        'insert into chain_capture_ranges (run_id, from_block, to_block, state, error) values (?, ?, ?, ?, ?)',
      ].join(' '));
      for (const range of ranges) {
        insertRange.run(run_id, range.from_block, range.to_block, range.error ? 'gap' : 'indexed', range.error ?? null);
      }
    })();
    return {
      run_id, genesis_hash, chain_name,
      requested: { from_block: options.from_block, to_block: options.to_block },
      indexed_ranges: ranges.filter((range) => !range.error).map(({ from_block, to_block }) => ({ from_block, to_block })),
      gaps: ranges.filter((range) => range.error).map(({ from_block, to_block, error }) => ({ from_block, to_block, error: error! })),
    };
  } finally {
    database.close();
    await api.disconnect();
  }
}
