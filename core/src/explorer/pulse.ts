import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { atomicWriteJson } from '../capture/files.js';

const treasury = '0x' + Buffer.from('modlpy/trsry').toString('hex').padEnd(64, '0');
const router = '0x9C13FE9242dfe2ba2Cd446480A9308279aA74cb6';

const DEFAULT_ETH_RPC = 'https://ethereum-rpc.publicnode.com';
const ROUTER_CALLS = {
  paused: '0x5c975abb',
  latestCommittedBatchHash: '0x71a8cf2d',
  latestCommittedBatchTimestamp: '0xd456fd51',
} as const;

async function ethPost<T>(url: string, method: string, params: unknown[]): Promise<T | null> {
  const response = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) return null;
  const body = await response.json() as { result?: T; error?: unknown };
  return body.error || body.result === undefined ? null : body.result;
}

async function routerCheck(url: string) {
  const [pausedHex, batchHash, batchTsHex, block] = await Promise.all([
    ethPost<string>(url, 'eth_call', [{ to: router, data: ROUTER_CALLS.paused }, 'finalized']),
    ethPost<string>(url, 'eth_call', [{ to: router, data: ROUTER_CALLS.latestCommittedBatchHash }, 'finalized']).catch(() => null),
    ethPost<string>(url, 'eth_call', [{ to: router, data: ROUTER_CALLS.latestCommittedBatchTimestamp }, 'finalized']).catch(() => null),
    ethPost<{ number?: string }>(url, 'eth_getBlockByNumber', ['finalized', false]).catch(() => null),
  ]);
  if (!pausedHex || !/^0x0{63}[01]$/.test(pausedHex)) return null;
  const ethereum_block = block?.number && /^0x[0-9a-f]+$/i.test(block.number) ? Number(BigInt(block.number)) : null;
  const last_batch_hash = batchHash && /^0x[0-9a-f]{64}$/i.test(batchHash) ? batchHash : null;
  const last_batch_ms = batchTsHex && /^0x[0-9a-f]{64}$/i.test(batchTsHex) ? Number(BigInt(batchTsHex)) * 1000 : null;
  return { router, paused: BigInt(pausedHex) === 1n, ethereum_block, last_batch_hash, last_batch_ms };
}

export async function writePulse(root: string, rpc = 'https://rpc.vara.network', ethRpc?: string) {
  const resolvedEthRpc = ethRpc === undefined
    ? (process.env.AAN_ETH_RPC ?? DEFAULT_ETH_RPC)
    : ethRpc;
  const useEthRpc = resolvedEthRpc && !/^(none|off)$/i.test(resolvedEthRpc.trim()) ? resolvedEthRpc : null;
  const { ApiPromise, HttpProvider, WsProvider } = await import('@polkadot/api');
  const provider = /^wss?:/.test(rpc) ? new WsProvider(rpc) : new HttpProvider(rpc);
  try {
    const api = await ApiPromise.create({ provider: provider as never, throwOnConnect: true, noInitWarn: true });
    const hash = await api.rpc.chain.getFinalizedHead();
    const [header, runtime, at] = await Promise.all([
      api.rpc.chain.getHeader(hash), api.rpc.state.getRuntimeVersion(hash), api.at(hash),
    ]);
    const checked_at = new Date().toISOString();
    const refs = at.query.referenda;
    const [count, account, vara_eth] = await Promise.all([
      refs?.referendumCount?.().then(v => Number(v.toString())).catch(() => null),
      at.query.system?.account?.(treasury).catch(() => null),
      useEthRpc ? routerCheck(useEthRpc).catch(() => null) : null,
    ]);
    const balance = (account as unknown as { data?: { free?: { toString(): string } } })?.data?.free?.toString();
    let ongoing_count: number | null = null;
    // The count is a high-water mark. A truncated sample cannot establish an ongoing total.
    if (count != null && refs?.referendumInfoFor && count <= 10000) {
      try {
        let ongoing = 0;
        for (let start = 0; start < count; start += 128) {
          const ids = Array.from({ length: Math.min(128, count - start) }, (_, i) => start + i);
          const rows = await refs.referendumInfoFor.multi(ids);
          if (rows.length !== ids.length) throw new Error('Incomplete referenda');
          for (const row of rows) {
            const value = row.toJSON();
            if (!value || typeof value !== 'object') throw new Error('Unreadable referendum');
            if (Object.hasOwn(value, 'ongoing')) ongoing++;
          }
        }
        ongoing_count = ongoing;
      } catch { /* Keep the finalized head even if governance storage is unavailable. */ }
    }
    const pulse = {
      schema_version: 1, checked_at, finalized_hash: hash.toHex(), finalized_block: header.number.toNumber(),
      spec_version: runtime.specVersion.toNumber(), referendum_count: count ?? null, ongoing_count,
      treasury_free_raw: balance ?? null, vara_eth,
    };
    await atomicWriteJson(join(root, 'pulse-status.json'), pulse);
    return pulse;
  } finally { await provider.disconnect(); }
}

export async function readPulse(root: string) {
  try {
    const data = JSON.parse(await readFile(join(root, 'pulse-status.json'), 'utf8'));
    const time = Date.parse(data?.checked_at);
    if (Number.isFinite(time) && Number.isSafeInteger(data.finalized_block) && data.finalized_block >= 0) {
      const { checked_at, finalized_hash, finalized_block, spec_version, referendum_count, ongoing_count, treasury_free_raw, vara_eth } = data;
      return {
        available: true, stale: Date.now() - time > 90 * 60000, checked_at, finalized_block,
        finalized_hash: finalized_hash ?? null, spec_version: spec_version ?? null,
        referendum_count: referendum_count ?? null, ongoing_count: ongoing_count ?? null,
        treasury_free_raw: treasury_free_raw ?? null, vara_eth: vara_eth ?? null,
      };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
  return { available: false };
}
