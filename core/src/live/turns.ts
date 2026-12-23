import type { Hex, Turn } from './types.js';

const KEPT = 60;
const POINTS = 20; // what the chain gives a validator for one block

/** The newest blocks, oldest first, and how many each validator made since the era began. In memory only: the first run after a start fills it again. */
export const turns: { era: number | null; validators: Hex[]; made: Map<Hex, number>; blocks: Turn[] } = { era: null, validators: [], made: new Map(), blocks: [] };

const bytes = (hex: string) => Buffer.from(hex.slice(2), 'hex');
/** A SCALE length and where what it counts begins. */
function lengthAt(raw: Buffer, at: number): [length: number, start: number] {
  const mode = raw[at]! & 3;
  if (mode === 3) throw new RangeError('A list on the chain is too long');
  return mode === 0 ? [raw[at]! >> 2, at + 1] : mode === 1 ? [raw.readUInt16LE(at) >> 2, at + 2] : [raw.readUInt32LE(at) >>> 2, at + 4];
}

/** The validators of a session in the order in which a block counts them. */
export function validatorsIn(list: Hex): Hex[] {
  const raw = bytes(list), [length, start] = lengthAt(raw, 0);
  if (raw.length !== start + 32 * length) throw new RangeError('The list of validators has another length than it says');
  return Array.from({ length }, (_, k) => '0x' + raw.toString('hex', start + 32 * k, start + 32 * k + 32));
}

/** Who made a block: its digest opens with the number of the validator whose turn it was. */
export function makerOf(digest: Hex, validators: Hex[]): Hex | null {
  const turn = /^0x[0-9a-f]{2}0642414245(?:34|b501)0[1-3]([0-9a-f]{8})/.exec(digest);
  return turn ? validators[Buffer.from(turn[1]!, 'hex').readUInt32LE()] ?? null : null;
}

/** How many blocks each validator made in an era, by the points it got for them. */
export function madeIn(points: Hex): Map<Hex, number> {
  const raw = bytes(points), [length, start] = lengthAt(raw, 4);
  return new Map(Array.from({ length }, (_, k) => { const at = start + 36 * k; return ['0x' + raw.toString('hex', at, at + 32), raw.readUInt32LE(at + 32) / POINTS]; }));
}

/** Whether somebody signed a transaction, which the chain's own upkeep does not have. */
export function signed(extrinsic: Hex): boolean {
  const raw = bytes(extrinsic);
  return (raw[lengthAt(raw, 0)[1]]! & 0x80) !== 0;
}

/** Adds blocks that follow each other. `made` replaces the counts, which is needed when the era is new or blocks were passed over. */
export function addTurns(blocks: Turn[], validators: Hex[], era: number, made: Map<Hex, number> | null): void {
  if (made) turns.made = made; else for (const { by } of blocks) if (by) turns.made.set(by, (turns.made.get(by) ?? 0) + 1);
  turns.blocks = [...follows(blocks) ? turns.blocks : [], ...blocks].slice(-KEPT);
  turns.validators = validators;
  turns.era = era;
}
export const follows = (blocks: Turn[]) => blocks[0]?.block === (turns.blocks.at(-1)?.block ?? NaN) + 1;
