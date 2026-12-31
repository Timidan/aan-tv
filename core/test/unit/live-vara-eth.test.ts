import { describe, expect, it } from 'vitest';
import { readVaraEth, VARA_ETH_ROUTER, WVARA } from '../../src/live/state/vara-eth.js';
import type { Hex } from '../../src/live/types.js';

const word = (n: bigint | number) => '0x' + BigInt(n).toString(16).padStart(64, '0') as Hex;
const BATCH_HASH = ('0x' + 'ab'.repeat(32)) as Hex;
const TX_1 = ('0x' + '11'.repeat(32)) as Hex;
const TX_2 = ('0x' + '22'.repeat(32)) as Hex;

function mockEndpoint(opts: { block: number; ts: number; logs?: unknown[]; failLogs?: boolean; oldestLogs?: number }) {
  return {
    async send<T>(method: string, params: unknown[]): Promise<T> {
      if (method === 'eth_getBlockByNumber') {
        const tag = params[0];
        if (tag === 'finalized') {
          return { number: '0x' + opts.block.toString(16), timestamp: '0x' + opts.ts.toString(16) } as T;
        }
        return { number: tag, timestamp: '0x' + (opts.ts - 600).toString(16) } as T;
      }
      if (method === 'eth_call') {
        const { to, data } = params[0] as { to: string; data: string };
        if (to === VARA_ETH_ROUTER) {
          switch (data) {
            case '0x5c975abb': return word(0) as T;
            case '0xed612f8c': return word(7) as T;
            case '0xedc87225': return word(5) as T;
            case '0x96a2ddfa': return word(12) as T;
            case '0x007a32e7': return word(4) as T;
            case '0x71a8cf2d': return BATCH_HASH as T;
            case '0xd456fd51': return word(opts.ts - 2 * 86400) as T;
            case '0xcacf66ab': return word(opts.ts - 30 * 86400) as T;
            case '0x88f50cf0': return ('0x' + WVARA.slice(2).padStart(64, '0')) as T;
          }
        }
        if (to === WVARA) {
          if (data === '0x18160ddd') return word(1_000_000n) as T;
          if (data.startsWith('0x70a08231')) return word(250_000n) as T;
        }
      }
      if (method === 'eth_getLogs') {
        if (opts.failLogs) throw new Error('rate limited');
        if (Number((params[0] as { fromBlock: string }).fromBlock) < (opts.oldestLogs ?? 0)) throw new Error('Archive requests require a personal token');
        return (opts.logs ?? []) as T;
      }
      throw new Error(`Unexpected RPC call: ${method}`);
    },
  };
}

describe('readVaraEth', () => {
  it('decodes Router aggregates and incrementally scans logs', async () => {
    const first = await readVaraEth(null, {
      endpoint: mockEndpoint({
        block: 1000,
        ts: 1_800_000_000,
        logs: [{
          blockNumber: '0x3e0',
          transactionHash: TX_1,
          logIndex: '0x0',
          topics: ['0x' + 'cc'.repeat(32)],
          data: '0x',
        }],
      }),
      lookbackBlocks: 100,
      chunkBlocks: 50,
    });

    expect(first).toMatchObject({
      paused: false,
      validators: 7,
      validators_threshold: 5,
      programs: 12,
      validated_codes: 4,
      last_batch_hash: BATCH_HASH,
      days_since_last_batch: 2,
      wvara_total_supply_raw: '1000000',
      wvara_held_by_router_raw: '250000',
      scanned_from_block: 901,
      scanned_to_block: 1000,
    });
    expect(first.events).toHaveLength(1);
    expect(first.events[0]?.etherscan).toBe(`https://etherscan.io/tx/${TX_1}`);

    const second = await readVaraEth(first, {
      endpoint: mockEndpoint({
        block: 1010,
        ts: 1_800_000_120,
        logs: [{
          blockNumber: '0x3f2',
          transactionHash: TX_2,
          logIndex: '0x1',
          topics: ['0x' + 'dd'.repeat(32)],
          data: '0x1234',
        }],
      }),
      chunkBlocks: 50,
    });
    expect(second.scanned_to_block).toBe(1010);
    expect(second.events.map(e => e.tx_hash)).toEqual([TX_2, TX_1]);
  });

  it('preserves previous events if eth_getLogs fails', async () => {
    const prior = await readVaraEth(null, {
      endpoint: mockEndpoint({
        block: 1000,
        ts: 1_800_000_000,
        logs: [{
          blockNumber: '0x3e0',
          transactionHash: TX_1,
          logIndex: '0x0',
          topics: ['0x' + 'cc'.repeat(32)],
          data: '0x',
        }],
      }),
      lookbackBlocks: 100,
    });

    const fallback = await readVaraEth(prior, {
      endpoint: mockEndpoint({ block: 1020, ts: 1_800_000_240, failLogs: true }),
    });
    expect(fallback.ethereum_block).toBe(1020);
    expect(fallback.scanned_to_block).toBe(1000);
    expect(fallback.events).toHaveLength(1);
  });

  it('stays inside the blocks a public node keeps logs for, on the first scan and after a long break', async () => {
    const node = (block: number) => mockEndpoint({ block, ts: 1_800_000_000, oldestLogs: block - 9_900 });
    const first = await readVaraEth(null, { endpoint: node(100_000) });
    expect(first).toMatchObject({ scanned_from_block: 92_801, scanned_to_block: 100_000 });

    const after = await readVaraEth(first, { endpoint: node(120_000) });
    expect(after).toMatchObject({ scanned_from_block: 112_801, scanned_to_block: 120_000 });
  });
});
