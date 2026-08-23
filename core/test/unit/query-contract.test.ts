import { describe, expect, test } from 'vitest';

import {
  InteractionPageQuery,
  RuntimeContractQuery,
  querySetSha256,
} from '../../src/capture/index.js';

describe('source query contract', () => {
  test('schema drift probe fingerprints field type wrappers as well as names', () => {
    expect(RuntimeContractQuery).toContain('type {');
    expect(RuntimeContractQuery.match(/ofType/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test('interaction window is half-open and query set hash is stable-width', () => {
    expect(InteractionPageQuery).toContain('greaterThanOrEqualTo: $start');
    expect(InteractionPageQuery).toContain('lessThan: $end');
    expect(InteractionPageQuery).toContain('lessThanOrEqualTo: $cutoff');
    expect(querySetSha256()).toMatch(/^[a-f0-9]{64}$/);
  });
});
