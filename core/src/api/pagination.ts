import { canonicalJson } from '../evidence/canonical.js';

interface CursorPayload {
  version: 1;
  publication_id: string;
  collection: string;
  after: string;
}

function assertCursorField(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new Error('Cursor ' + name + ' was invalid');
  }
  return value;
}

export function encodeCursor(input: {
  publication_id: string;
  collection: string;
  after: string;
}): string {
  const payload: CursorPayload = {
    version: 1,
    publication_id: assertCursorField(input.publication_id, 'publication'),
    collection: assertCursorField(input.collection, 'collection'),
    after: assertCursorField(input.after, 'position'),
  };
  return Buffer.from(canonicalJson(payload)).toString('base64url');
}

export function decodeCursor(
  cursor: string,
  expected: { publication_id: string; collection: string },
): { after: string } {
  if (cursor.length === 0 || cursor.length > 2048 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new Error('Cursor encoding was invalid');
  }
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
  } catch {
    throw new Error('Cursor encoding was invalid');
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Cursor payload was invalid');
  }
  const payload = value as Partial<CursorPayload>;
  const keys = Object.keys(payload).sort().join(',');
  if (keys !== 'after,collection,publication_id,version' || payload.version !== 1) {
    throw new Error('Cursor payload was invalid');
  }
  const publicationId = assertCursorField(payload.publication_id, 'publication');
  const collection = assertCursorField(payload.collection, 'collection');
  const after = assertCursorField(payload.after, 'position');
  if (publicationId !== expected.publication_id) {
    throw new Error('Cursor publication did not match the selected Publication');
  }
  if (collection !== expected.collection) {
    throw new Error('Cursor collection did not match the requested collection');
  }
  return { after };
}

export function paginateByKey<T>(
  values: readonly T[],
  input: {
    publication_id: string;
    collection: string;
    limit: number;
    cursor?: string | null;
    key: (value: T) => string;
  },
): { items: T[]; next_cursor: string | null } {
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100) {
    throw new Error('Pagination limit must be between 1 and 100');
  }
  let start = 0;
  if (input.cursor) {
    const { after } = decodeCursor(input.cursor, {
      publication_id: input.publication_id,
      collection: input.collection,
    });
    const position = values.findIndex((value) => input.key(value) === after);
    if (position < 0) throw new Error('Cursor position was not present in this Publication');
    start = position + 1;
  }
  const items = values.slice(start, start + input.limit);
  const hasMore = start + items.length < values.length;
  const last = items.at(-1);
  return {
    items: [...items],
    next_cursor: hasMore && last !== undefined
      ? encodeCursor({
        publication_id: input.publication_id,
        collection: input.collection,
        after: input.key(last),
      })
      : null,
  };
}
