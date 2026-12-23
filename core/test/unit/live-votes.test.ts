import { expect, test } from 'vitest';

import { threshold } from '../../src/live/state/governance.js';

const curve = (type: string, fields: Record<string, number>) => ({ type, inner: { get: (field: string) => fields[field] } }) as unknown as Parameters<typeof threshold>[0];

test('says what share a vote needs as its time runs out, for each kind of curve the chain has', () => {
  const linear = curve('LinearDecreasing', { length: 1e9, floor: 5e8, ceil: 1e9 }), stepped = curve('SteppedDecreasing', { begin: 5e8, end: 1e8, step: 1e8, period: 25e7 });
  const reciprocal = curve('Reciprocal', { factor: 222_222_224, xOffset: 333_333_335, yOffset: 333_333_332 });
  const at = (one: typeof linear, ...times: number[]) => times.map((x) => Math.round(threshold(one, x * 1e9) / 1e6));
  expect(at(linear, 0, 0.5, 1)).toEqual([1000, 750, 500]);
  expect(at(stepped, 0, 0.24, 0.3, 0.5, 1)).toEqual([500, 500, 400, 300, 100]);
  expect(at(reciprocal, 0, 0.5, 1)).toEqual([1000, 600, 500]);
});
