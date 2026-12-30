import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openEvidenceReader, openEvidenceWriter } from '../../src/evidence/database.js';

describe('openEvidenceReader verify option', () => {
  it('enforces query_only and schema checks with verify: false while keeping full verify by default', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-reader-verify-'));
    const path = join(root, 'evidence.sqlite');
    try {
      const writer = await openEvidenceWriter(path);
      writer.close();

      // Introduce an orphaned foreign key to confirm verify: true catches it and verify: false skips the full scan.
      const raw = new Database(path);
      raw.pragma('foreign_keys = OFF');
      raw.prepare("INSERT INTO explorer_current (singleton, capture_id) VALUES (1, 'capture_missing')").run();
      raw.close();

      await expect(openEvidenceReader(path)).rejects.toThrow(/foreign-key check failed/);

      const reader = await openEvidenceReader(path, { verify: false });
      try {
        expect(reader.pragma('query_only', { simple: true })).toBe(1);
        expect(reader.pragma('foreign_keys', { simple: true })).toBe(1);
        expect(() => reader.prepare('DELETE FROM explorer_current').run()).toThrow(/readonly|read-only/i);
      } finally {
        reader.close();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
