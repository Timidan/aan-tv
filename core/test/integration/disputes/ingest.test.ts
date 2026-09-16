import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { ingestDisputeSpool } from '../../../src/disputes/ingest.js';
import { DisputeSpool } from '../../../src/disputes/spool.js';
import { migrateEvidenceDatabase } from '../../../src/evidence/database.js';
import { removeTree } from '../../helpers/remove-tree.js';

const roots: string[] = [];

describe('single-writer dispute projection', () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map(removeTree));
  });

  it('ingests only receipt/public fields and remains idempotent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-dispute-ingest-'));
    roots.push(root);
    const spoolRoot = join(root, 'intake');
    const databasePath = join(root, 'evidence.sqlite');
    await expect(migrateEvidenceDatabase(databasePath)).resolves.toMatchObject({
      schema_version: 12,
    });
    let counter = 1;
    const spool = new DisputeSpool({
      root: spoolRoot,
      rate_limit_secret: Buffer.alloc(32, 0x33),
      now: () => new Date('2026-08-28T00:00:00.000Z'),
      random_bytes: (bytes) => Buffer.alloc(bytes, counter++),
    });
    const receipt = await spool.submit({
      schema_version: 1,
      target: { kind: 'capture', id: 'capture_' + 'a'.repeat(64) },
      reason: 'incorrect_fact',
      supporting_text: 'PRIVATE-SUPPORTING-TEXT must never enter the evidence database.',
      supporting_urls: ['https://private-reference.example/evidence'],
      private_contact: 'PRIVATE-CONTACT-VALUE',
      honeypot: '',
    }, '203.0.113.22');
    const triaged = await spool.triage({
      receipt_token: receipt.receipt_token,
      operator_id: 'editor-01',
      decision: 'open',
    });
    if (!triaged.public_case) throw new Error('Expected public case');
    const orphanCaseId = 'case_' + 'f'.repeat(32);
    await writeFile(join(spoolRoot, 'public', 'cases', orphanCaseId + '.json'), JSON.stringify({
      ...triaged.public_case,
      public_case_id: orphanCaseId,
    }), 'utf8');

    const first = await ingestDisputeSpool({
      spool_root: spoolRoot,
      database_path: databasePath,
      now: () => new Date('2026-08-28T00:05:00.000Z'),
    });
    const second = await ingestDisputeSpool({
      spool_root: spoolRoot,
      database_path: databasePath,
      now: () => new Date('2026-08-28T00:06:00.000Z'),
    });
    expect(first).toMatchObject({
      receipt_count: 1,
      public_case_count: 1,
      pending_public_case_count: 1,
    });
    expect(second).toMatchObject({ receipt_count: 1, public_case_count: 1 });

    const database = new Database(databasePath, { readonly: true });
    try {
      expect(database.prepare(
        'select state, public_case_id from dispute_receipts',
      ).all()).toEqual([{
        state: 'triaged',
        public_case_id: triaged.public_case.public_case_id,
      }]);
      expect(database.prepare([
        'select state, target_kind, target_id, reason, correction_publication_id',
        'from disputes_public',
      ].join(' ')).all()).toEqual([{
        state: 'open',
        target_kind: 'capture',
        target_id: 'capture_' + 'a'.repeat(64),
        reason: 'incorrect_fact',
        correction_publication_id: null,
      }]);
      const serialized = JSON.stringify(database.prepare(
        'select * from dispute_receipts join disputes_public using (receipt_storage_key)',
      ).all());
      expect(serialized).not.toMatch(
        /PRIVATE-SUPPORTING-TEXT|PRIVATE-CONTACT-VALUE|private-reference|203\.0\.113\.22|ip_hash/,
      );
    } finally {
      database.close();
    }

    const tampered = new Database(databasePath);
    try {
      tampered.prepare(
        "update dispute_receipts set received_at = '2026-08-27T23:59:59.000Z'",
      ).run();
    } finally {
      tampered.close();
    }
    await expect(ingestDisputeSpool({
      spool_root: spoolRoot,
      database_path: databasePath,
      now: () => new Date('2026-08-28T00:07:00.000Z'),
    })).rejects.toThrow(/ledger conflicted/i);
  });
});
