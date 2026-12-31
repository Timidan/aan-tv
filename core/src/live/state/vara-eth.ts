import type { Hex, VaraEthEvent, VaraEthReading } from '../types.js';
import { Endpoint, ethereum } from './rpc.js';

export const VARA_ETH_ROUTER: Hex = '0x9C13FE9242dfe2ba2Cd446480A9308279aA74cb6';
export const WVARA: Hex = '0xB67010F2246814e5c39593ac23A925D9e9d7E5aD';

const ROUTER_CALLS = {
  paused: '0x5c975abb',
  validatorsCount: '0xed612f8c',
  validatorsThreshold: '0xedc87225',
  programsCount: '0x96a2ddfa',
  validatedCodesCount: '0x007a32e7',
  latestCommittedBatchHash: '0x71a8cf2d',
  latestCommittedBatchTimestamp: '0xd456fd51',
  genesisTimestamp: '0xcacf66ab',
  wrappedVara: '0x88f50cf0',
} as const;

const TOTAL_SUPPLY = '0x18160ddd';
const BALANCE_OF = '0x70a08231';
/** About a day. The public node answers eth_getLogs only for roughly its newest 10,000 blocks, whatever the span, and calls anything older an archive request. */
const LOOKBACK_BLOCKS = 7_200;
const LOG_CHUNK_BLOCKS = 5_000;
const MAX_EVENTS = 200;

const padAddress = (addr: string) => addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const hexToBigInt = (raw: Hex) => BigInt(raw);
const hexToNumber = (raw: Hex) => Number(hexToBigInt(raw));

interface RawEthBlock { number: Hex; timestamp: Hex }
interface RawEthLog {
  blockNumber: Hex;
  transactionHash: Hex;
  logIndex: Hex;
  topics: Hex[];
  data: Hex;
}

export interface VaraEthReadOptions {
  endpoint?: Pick<Endpoint, 'send'>;
  router?: Hex;
  wvara?: Hex;
  lookbackBlocks?: number;
  chunkBlocks?: number;
}

export async function readVaraEth(
  last: VaraEthReading | null,
  options: VaraEthReadOptions = {},
): Promise<VaraEthReading> {
  const envRpc = process.env.AAN_ETH_RPC;
  const endpoint = options.endpoint ?? (envRpc ? new Endpoint(envRpc) : ethereum);
  const router = options.router ?? VARA_ETH_ROUTER;
  const wvara = options.wvara ?? WVARA;
  const lookback = options.lookbackBlocks ?? LOOKBACK_BLOCKS;
  const chunk = options.chunkBlocks ?? LOG_CHUNK_BLOCKS;

  const block = await endpoint.send<RawEthBlock | null>('eth_getBlockByNumber', ['finalized', false]);
  if (!block?.number || !block?.timestamp) {
    throw new Error('Ethereum finalized block unavailable');
  }
  const ethereum_block = hexToNumber(block.number);
  const ethereum_ts = hexToNumber(block.timestamp) * 1000;

  const call = (to: Hex, data: string) => endpoint.send<Hex>('eth_call', [{ to, data }, 'finalized']);
  const [
    pausedHex,
    validatorsHex,
    thresholdHex,
    programsHex,
    validatedCodesHex,
    lastBatchHash,
    lastBatchTsHex,
    genesisTsHex,
    totalSupplyHex,
    routerBalanceHex,
  ] = await Promise.all([
    call(router, ROUTER_CALLS.paused),
    call(router, ROUTER_CALLS.validatorsCount),
    call(router, ROUTER_CALLS.validatorsThreshold),
    call(router, ROUTER_CALLS.programsCount),
    call(router, ROUTER_CALLS.validatedCodesCount),
    call(router, ROUTER_CALLS.latestCommittedBatchHash),
    call(router, ROUTER_CALLS.latestCommittedBatchTimestamp),
    call(router, ROUTER_CALLS.genesisTimestamp),
    call(wvara, TOTAL_SUPPLY),
    call(wvara, BALANCE_OF + padAddress(router)),
  ]);

  const last_batch_ms = hexToNumber(lastBatchTsHex) * 1000;
  const genesis_ms = hexToNumber(genesisTsHex) * 1000;
  const days_since_last_batch = Math.max(0, Math.floor((ethereum_ts - last_batch_ms) / 86_400_000));

  let scanned_from_block = last?.scanned_from_block ?? null;
  let scanned_to_block = last?.scanned_to_block ?? null;
  const eventMap = new Map<string, VaraEthEvent>();
  for (const existing of last?.events ?? []) {
    eventMap.set(`${existing.tx_hash}:${existing.log_index}`, existing);
  }

  // After a long break the blocks since the last scan are out of reach. Going on from there would be refused every time.
  const oldest = Math.max(0, ethereum_block - lookback + 1);
  const resumes = scanned_to_block !== null && scanned_to_block + 1 >= oldest;
  const startFrom = resumes ? scanned_to_block! + 1 : oldest;

  if (startFrom <= ethereum_block) {
    try {
      const freshLogs: RawEthLog[] = [];
      for (let from = startFrom; from <= ethereum_block; from += chunk) {
        const to = Math.min(ethereum_block, from + chunk - 1);
        const batch = await endpoint.send<RawEthLog[]>('eth_getLogs', [{
          address: router,
          fromBlock: '0x' + from.toString(16),
          toBlock: '0x' + to.toString(16),
        }]);
        if (Array.isArray(batch)) freshLogs.push(...batch);
      }

      const blockNumbers = [...new Set(freshLogs.map(log => hexToNumber(log.blockNumber)))];
      const blockTimes = new Map<number, number | null>();
      await Promise.all(blockNumbers.map(async (num) => {
        try {
          const b = await endpoint.send<RawEthBlock | null>('eth_getBlockByNumber', ['0x' + num.toString(16), false]);
          blockTimes.set(num, b?.timestamp ? hexToNumber(b.timestamp) * 1000 : null);
        } catch {
          blockTimes.set(num, null);
        }
      }));

      for (const log of freshLogs) {
        const blockNum = hexToNumber(log.blockNumber);
        const logIndex = hexToNumber(log.logIndex);
        const key = `${log.transactionHash}:${logIndex}`;
        eventMap.set(key, {
          block: blockNum,
          tx_hash: log.transactionHash,
          log_index: logIndex,
          topic0: log.topics?.[0] ?? null,
          topics: log.topics ?? [],
          data: log.data ?? '0x',
          ts: blockTimes.get(blockNum) ?? null,
          etherscan: `https://etherscan.io/tx/${log.transactionHash}`,
        });
      }

      // The stretch named has no gap in it: after a break it begins anew. Events found before it are kept.
      if (!resumes || scanned_from_block === null) scanned_from_block = startFrom;
      scanned_to_block = ethereum_block;
    } catch {
      // Keep prior scanned events and cursor if eth_getLogs is unavailable or rate-limited.
    }
  }

  const events = [...eventMap.values()]
    .sort((a, b) => b.block - a.block || b.log_index - a.log_index)
    .slice(0, MAX_EVENTS);

  return {
    router,
    wvara,
    ethereum_block,
    ethereum_ts,
    paused: hexToBigInt(pausedHex) === 1n,
    validators: hexToNumber(validatorsHex),
    validators_threshold: hexToNumber(thresholdHex),
    programs: hexToNumber(programsHex),
    validated_codes: hexToNumber(validatedCodesHex),
    genesis_ms,
    last_batch_ms,
    last_batch_hash: lastBatchHash,
    days_since_last_batch,
    wvara_total_supply_raw: hexToBigInt(totalSupplyHex).toString(),
    wvara_held_by_router_raw: hexToBigInt(routerBalanceHex).toString(),
    scanned_from_block,
    scanned_to_block,
    events,
  };
}
