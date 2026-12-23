import type Database from 'better-sqlite3';

import type { AddressView, Hex } from './types.js';

type Known = NonNullable<AddressView['known']>;

const WIKI = 'https://github.com/gear-foundation/vara-wiki/blob/master/src/addresses/bridge-addresses.js';
const BRIDGE_APP = 'https://bridge.vara.network/assets/index-DcAFc6N4.js';
const RIVR = 'https://github.com/gear-foundation/vara-trading-skill/blob/master/skill-pack/references/rivrdex-deployments.md';
const GROW_FEES = 'https://github.com/DefiLlama/dimension-adapters/blob/master/fees/vara-grow-streams/index.ts';
const GROW_TOKENS = 'https://github.com/DefiLlama/DefiLlama-Adapters/blob/main/projects/vara-grow-streams/index.js';
const GROW_DESK = 'https://github.com/DefiLlama/dimension-adapters/blob/master/helpers/growstreams.ts';

/** Addresses that somebody else has named in public. `source` is where: it holds the address, or for the two admins the program whose own state names them. */
export const KNOWN = new Map<Hex, Known>(([
  ['0x99762d5f8b416baca9b27cb77a448866755c6b9e9e40743378cce4e833221e1c', 'Bridge historical proxy', 'The program that answers which bridge light client holds a given Ethereum block.', WIKI],
  ['0x440e8faddaef7e9cc7230564fd062cd807d4a957d2dfe61da8638ee633d72f7f', 'Bridge token manager', 'The program that takes tokens in on Vara and asks the bridge to pay them out on Ethereum.', WIKI],
  ['0xcc1901de1f8134ed2c2d30775e4840084ad5d527cfcbf63c3247df24a2e3075e', 'Bridging payment', 'The program that takes the fee for a relayer to deliver a transfer.', WIKI],
  ['0xd1de816d7dce6439504552686ab333e5b7302b1549763656b30af1f8a5871b6a', 'WUSDC', 'The token that stands for USDC from Ethereum on Vara.', WIKI],
  ['0x4255ff4a87a4c13dc39f74ace8c4948bbef2f75fb639d66639a1cfcc99e6243e', 'WUSDT', 'The token that stands for USDT from Ethereum on Vara.', WIKI],
  ['0xde45bdbb0345919a11561d43a5082e0b25061d4a2c6eb80009c1cfbccb80d0de', 'WETH', 'The token that stands for WETH from Ethereum on Vara.', WIKI],
  ['0x4984671804477d0689eabcd5418eb751207f20f251eaf7884a25b98645f342b1', 'WBTC', 'The token that stands for WBTC from Ethereum on Vara.', WIKI],
  ['0x29c42c668012b1ce20720e4615229215023281ef4676fdc77bf047d7fbcb9d17', 'Wrapped VARA (WVARA)', 'The token that stands for VARA inside programs and on the bridge.', WIKI],
  ['0xc52ba8e0288bb897ac4c9c8de03fb9848f9f65b1a78360fc7c1515ca621120b2', 'Bridge light client', "The program the Vara bridge uses to follow Ethereum's finalized blocks.", BRIDGE_APP],
  ['0xbdc6cbde7047f3a742c589a0073412cecdb56bd541a7d2b1810d134794d82029', 'Bridge light client (old)', "The program the Vara bridge used before to follow Ethereum's finalized blocks.", BRIDGE_APP],
  ['0x943b74e9655497ee984022c7ecd6c5016edacc8eaf3a372d81c95efa83dd3f21', 'RivrDEX factory', 'The RivrDEX program that creates its pools.', RIVR],
  ['0x038534fe3ec91c4a9b4074f14908bfeca6358da0515772a428d8c489fdd134a1', 'RivrDEX WVARA/WUSDT pool', 'The RivrDEX pool where WVARA and WUSDT are swapped.', RIVR],
  ['0x8298c2eea5c6bbe55a9cfe72283b5399098fd6a54d9a2a14c2bedba8eea50659', 'GrowStreams streams (old)', 'The earlier GrowStreams program that pays tokens out by the second.', GROW_FEES],
  ['0x4ae03ca006e92fe188d3c61d3d39a1d05c9fdf1c0a16c750b103269deccfa784', 'GrowStreams streams', 'The current GrowStreams program that pays tokens out by the second.', GROW_FEES],
  ['0x7697bb2e8655e6cd7294389a0289355f48fd5459914d2a735c9966dad548bd4f', 'GrowStreams bounties', 'The GrowStreams program that holds and pays bounties.', GROW_FEES],
  ['0x04314af41b7dbac322e3e66920211d2f799719e1cdc3122a99752f72b6ae84ee', 'GrowStreams VARA, gVARA (old)', 'The earlier GrowStreams token that wraps VARA so it can be streamed.', GROW_TOKENS],
  ['0x086c7257f39302f9346ed8b7d2839ef1c728fc04997b6056581c0b3f396710ee', 'GrowStreams VARA, gVARA', 'The current GrowStreams token that wraps VARA so it can be streamed.', GROW_TOKENS],
  ['0x8073da7aa8e51624ef4c1d41a8e22065cfe8b9ff9e6d5b7f969158397465da81', 'GrowStreams perps desk', 'The GrowStreams program where stock and perpetual positions are opened and closed.', GROW_DESK],
  ['0x2c1dd07810480a34b7369fbf0ff0c97651c6db1f26ffc5eaff6490d6b20263cf', 'GrowStreams spot order book', 'The GrowStreams program that matches spot orders.', GROW_DESK],
] as const).map(([id, label, what, source]) => [id, { label, what, source }]));

/** What to call an address: the name in the interface its own code publishes, else the one it is known by. */
export function labelsIn(db: Database.Database): (id: Hex) => string | null {
  const own = db.prepare('SELECT codes.label FROM programs JOIN codes ON codes.id = programs.code_id WHERE programs.id = ?').pluck();
  return (id) => (own.get(id) as string | null | undefined) ?? KNOWN.get(id)?.label ?? null;
}
