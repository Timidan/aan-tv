import { describe, expect, it } from 'vitest';

import { BoundedLruCache } from '../../../src/api/lru.js';
import { PublicationReader } from '../../../src/api/context.js';

describe('bounded verified Publication cache', () => {
  it('evicts the least recently used entry and refreshes reads', () => {
    const cache = new BoundedLruCache<string, number>(2);
    cache.set('first', 1);
    cache.set('second', 2);
    expect(cache.get('first')).toBe(1);
    cache.set('third', 3);
    expect(cache.keys()).toEqual(['first', 'third']);
    expect(cache.get('second')).toBeUndefined();
  });

  it('rejects an unbounded or empty configuration', () => {
    expect(() => new BoundedLruCache(0)).toThrow(/positive integer/i);
    expect(() => new BoundedLruCache(Number.POSITIVE_INFINITY)).toThrow(/positive integer/i);
  });

  it('keeps the verified Publication working set explicitly small', () => {
    expect(PublicationReader.MAX_VERIFIED_PUBLICATIONS).toBe(8);
  });
});
