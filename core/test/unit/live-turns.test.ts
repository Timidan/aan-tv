import { expect, it } from 'vitest';

import { madeIn, makerOf, signed, validatorsIn } from '../../src/live/turns.js';

const id = (byte: string) => '0x' + byte.repeat(32);
const list = '0x0c' + ['11', '22', '33'].map((byte) => byte.repeat(32)).join('');

it('finds who made a block in both kinds of turns, and how many each made', () => {
  const validators = validatorsIn(list);
  expect(makerOf('0x0806424142453402020000000d18b9230000000004424545468400', validators)).toBe(id('33')); // a turn that was assigned
  expect(makerOf('0x080642414245b5010101000000' + '0d18b92300000000' + '00'.repeat(96), validators)).toBe(id('22')); // a turn that was drawn, whose length takes two bytes
  expect(makerOf('0x0806424142453402090000000d18b92300000000', validators)).toBeNull(); // nobody has this number
  expect(() => validatorsIn(list + '00')).toThrow();
  expect(madeIn('0x3c000000' + '08' + '11'.repeat(32) + '14000000' + '33'.repeat(32) + '28000000')).toEqual(new Map([[id('11'), 1], [id('33'), 2]]));
  expect([signed('0x280403000b' + '00'.repeat(6)), signed('0x2884' + '00'.repeat(9))]).toEqual([false, true]);
});
