import Database from 'better-sqlite3';
import { describe, expect, test } from 'vitest';

describe('SQLite runtime', () => {
  test('loads the pinned native binding and executes a real in-memory query', () => {
    const database = new Database(':memory:');
    try {
      const row = database.prepare('select 1 as ok').get() as { ok: number };
      expect(row).toEqual({ ok: 1 });
    } finally {
      database.close();
    }
  });
});
