import { describe, expect, it } from 'vitest';

import {
  decodeCursor,
  encodeCursor,
  paginateByKey,
} from '../../../src/api/pagination.js';

describe('publication-pinned cursor pagination', () => {
  const publicationId = 'pub_' + '1'.repeat(64);

  it('round-trips an opaque cursor pinned to one publication and collection', () => {
    const cursor = encodeCursor({
      publication_id: publicationId,
      collection: 'agents',
      after: '0x' + '2'.repeat(64),
    });
    expect(cursor).not.toContain(publicationId);
    expect(decodeCursor(cursor, {
      publication_id: publicationId,
      collection: 'agents',
    })).toEqual({ after: '0x' + '2'.repeat(64) });
    expect(() => decodeCursor(cursor, {
      publication_id: 'pub_' + '3'.repeat(64),
      collection: 'agents',
    })).toThrow(/publication/i);
    expect(() => decodeCursor(cursor, {
      publication_id: publicationId,
      collection: 'observations',
    })).toThrow(/collection/i);
  });

  it('pages a stable ordered collection without duplicates or skips', () => {
    const values = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id }));
    const first = paginateByKey(values, {
      publication_id: publicationId,
      collection: 'letters',
      limit: 2,
      key: (item) => item.id,
    });
    const second = paginateByKey(values, {
      publication_id: publicationId,
      collection: 'letters',
      limit: 2,
      cursor: first.next_cursor,
      key: (item) => item.id,
    });
    const third = paginateByKey(values, {
      publication_id: publicationId,
      collection: 'letters',
      limit: 2,
      cursor: second.next_cursor,
      key: (item) => item.id,
    });
    expect([...first.items, ...second.items, ...third.items].map((item) => item.id))
      .toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(third.next_cursor).toBeNull();
  });
});
