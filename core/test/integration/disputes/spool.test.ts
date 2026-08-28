import { access, chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { DisputeSpool } from '../../../src/disputes/spool.js';
import { receiptStorageKey } from '../../../src/disputes/receipt.js';
import { removeTree } from '../../helpers/remove-tree.js';

const roots: string[] = [];

const intake = {
  schema_version: 1 as const,
  target: { kind: 'publication' as const, id: 'pub_' + 'a'.repeat(64) },
  reason: 'incorrect_fact' as const,
  supporting_text: 'The source record and the published sentence do not match.',
  supporting_urls: ['https://example.com/evidence'],
  private_contact: 'operator@example.com',
  honeypot: '' as const,
};

describe('atomic private dispute spool', () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map(removeTree));
  });

  it('separates private submission/contact bytes from receipt and public status', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-'));
    roots.push(root);
    let current = new Date('2026-08-27T12:00:00.000Z');
    let counter = 1;
    const spool = new DisputeSpool({
      root,
      rate_limit_secret: Buffer.alloc(32, 0x11),
      now: () => current,
      random_bytes: (bytes) => Buffer.alloc(bytes, counter++),
    });

    const receipt = await spool.submit(intake, '203.0.113.8');
    expect(receipt).toMatchObject({ state: 'received', public_case_id: null });
    const storageKey = receiptStorageKey(receipt.receipt_token);
    expect(storageKey).toMatch(/^[a-f0-9]{64}$/);

    const publicStatus = await spool.status(receipt.receipt_token);
    expect(JSON.stringify(publicStatus)).not.toMatch(
      /operator@example|supporting_text|supporting_urls|ip_hash|moderation/,
    );

    const submissionBytes = await readFile(
      join(root, 'private', 'submissions', storageKey + '.json'),
      'utf8',
    );
    const contactBytes = await readFile(
      join(root, 'private', 'contacts', storageKey + '.json'),
      'utf8',
    );
    expect(submissionBytes).toContain('supporting_text');
    expect(submissionBytes).not.toContain('operator@example.com');
    expect(contactBytes).toContain('operator@example.com');
    expect((await stat(join(root, 'private', 'contacts', storageKey + '.json'))).mode & 0o077)
      .toBe(0);

    current = new Date('2026-08-27T13:00:00.000Z');
    const triaged = await spool.triage({
      receipt_token: receipt.receipt_token,
      operator_id: 'editor-01',
      decision: 'open',
    });
    expect(triaged.public_case).toMatchObject({ state: 'open', target: intake.target });
    if (!triaged.public_case) throw new Error('Expected an opened public case');
    expect(triaged.public_case.public_case_id).toMatch(/^case_[a-f0-9]{32}$/);
    expect(JSON.stringify(triaged.public_case)).not.toMatch(/contact|supporting|ip_hash|operator/);
    expect((await spool.status(receipt.receipt_token)).public_case_id)
      .toBe(triaged.public_case.public_case_id);

    await expect(spool.triage({
      receipt_token: receipt.receipt_token,
      operator_id: 'editor-01',
      decision: 'open',
    })).resolves.toEqual(triaged);
  });

  it('persists the five-per-hour rotating abuse limit without storing raw IPs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-rate-'));
    roots.push(root);
    let counter = 1;
    const spool = new DisputeSpool({
      root,
      rate_limit_secret: Buffer.alloc(32, 0x22),
      now: () => new Date('2026-08-27T12:00:00.000Z'),
      random_bytes: (bytes) => Buffer.alloc(bytes, counter++),
    });
    for (let index = 0; index < 5; index += 1) {
      await expect(spool.submit(intake, '198.51.100.9')).resolves.toMatchObject({
        state: 'received',
      });
    }
    await expect(spool.submit(intake, '198.51.100.9')).rejects.toThrow(/rate limit/i);
    const rateFiles = await readFile(join(root, 'rate', 'state.json'), 'utf8');
    expect(rateFiles).not.toContain('198.51.100.9');
  });

  it('keeps the rolling-hour limit across the UTC hash-rotation boundary', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-midnight-rate-'));
    roots.push(root);
    let current = new Date('2026-08-27T23:59:00.000Z');
    let counter = 1;
    const spool = new DisputeSpool({
      root,
      rate_limit_secret: Buffer.alloc(32, 0x23),
      now: () => current,
      random_bytes: (bytes) => Buffer.alloc(bytes, counter++),
    });
    for (let index = 0; index < 5; index += 1) {
      await expect(spool.submit(intake, '198.51.100.11')).resolves.toMatchObject({
        state: 'received',
      });
    }
    current = new Date('2026-08-28T00:01:00.000Z');
    await expect(spool.submit(intake, '198.51.100.11')).rejects.toThrow(/rate limit/i);
  });

  it('serializes the abuse counter across intake process instances', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-process-rate-'));
    roots.push(root);
    let counter = 1;
    const input = {
      root,
      rate_limit_secret: Buffer.alloc(32, 0x26),
      now: () => new Date('2026-08-27T12:00:00.000Z'),
      random_bytes: (bytes: number) => Buffer.alloc(bytes, counter++),
    };
    const first = new DisputeSpool(input);
    const second = new DisputeSpool(input);
    const results = await Promise.allSettled(Array.from(
      { length: 6 },
      (_, index) => (index % 2 === 0 ? first : second).submit(intake, '198.51.100.12'),
    ));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(5);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
  });

  it('removes private fields when the final receipt write cannot complete', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-rollback-'));
    roots.push(root);
    await mkdir(join(root, 'receipts'), { mode: 0o500 });
    const spool = new DisputeSpool({
      root,
      rate_limit_secret: Buffer.alloc(32, 0x24),
      now: () => new Date('2026-08-27T12:00:00.000Z'),
      random_bytes: (bytes) => Buffer.alloc(bytes, 0x25),
    });

    await expect(spool.submit(intake, '198.51.100.10')).rejects.toThrow();
    expect(await readdir(join(root, 'private', 'submissions'))).toEqual([]);
    expect(await readdir(join(root, 'private', 'contacts'))).toEqual([]);
    await chmod(join(root, 'receipts'), 0o700);
  });

  it('deletes rejected, expired, and closed private fields at their policy cutoffs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-disputes-retain-'));
    roots.push(root);
    let current = new Date('2026-08-01T12:00:00.000Z');
    let counter = 1;
    const spool = new DisputeSpool({
      root,
      rate_limit_secret: Buffer.alloc(32, 0x66),
      now: () => current,
      random_bytes: (bytes) => Buffer.alloc(bytes, counter++),
    });

    const rejected = await spool.submit(intake, '192.0.2.1');
    const rejectedKey = receiptStorageKey(rejected.receipt_token);
    await spool.triage({
      receipt_token: rejected.receipt_token,
      operator_id: 'editor-01',
      decision: 'reject',
    });

    const opened = await spool.submit(intake, '192.0.2.2');
    const openedKey = receiptStorageKey(opened.receipt_token);
    const triaged = await spool.triage({
      receipt_token: opened.receipt_token,
      operator_id: 'editor-01',
      decision: 'open',
    });
    if (!triaged.public_case) throw new Error('Expected public case');
    await spool.closeCase({
      public_case_id: triaged.public_case.public_case_id,
      operator_id: 'editor-02',
      correction_publication_id: null,
    });
    const untriaged = await spool.submit(intake, '192.0.2.3');
    const untriagedKey = receiptStorageKey(untriaged.receipt_token);
    const sentinelPath = join(root, 'sentinel.json');
    await writeFile(sentinelPath, 'must survive malformed retention metadata', 'utf8');
    await mkdir(join(root, 'private', 'cases'), { recursive: true });
    await writeFile(join(root, 'private', 'cases', 'case_' + 'f'.repeat(32) + '.json'), JSON.stringify({
      schema_version: 1,
      public_case_id: 'case_' + 'f'.repeat(32),
      receipt_storage_key: '../../sentinel',
      opened_at: '2026-08-01T12:00:00.000Z',
      closed_at: '2026-08-01T12:00:00.000Z',
    }), 'utf8');
    await expect(spool.closeCase({
      public_case_id: triaged.public_case.public_case_id,
      operator_id: 'editor-02',
      correction_publication_id: null,
    })).resolves.toMatchObject({
      state: 'closed',
      public_case_id: triaged.public_case.public_case_id,
    });

    current = new Date('2026-11-01T12:00:01.000Z');
    const result = await spool.retain();
    expect(result).toMatchObject({
      rejected_private_deleted: 1,
      expired_private_deleted: 1,
      closed_private_deleted: 1,
      closed_contacts_deleted: 1,
      expired_rate_entries_deleted: 3,
    });
    await expect(access(join(root, 'private', 'submissions', rejectedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(access(join(root, 'private', 'contacts', rejectedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(access(join(root, 'private', 'contacts', openedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(access(join(root, 'private', 'submissions', openedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(access(sentinelPath)).resolves.toBeUndefined();
    await expect(access(join(root, 'private', 'submissions', untriagedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(access(join(root, 'private', 'contacts', untriagedKey + '.json')))
      .rejects.toMatchObject({ code: 'ENOENT' });
    await expect(spool.status(untriaged.receipt_token)).resolves.toMatchObject({
      state: 'expired',
      public_case_id: null,
    });
    await expect(spool.publicStatus(triaged.public_case.public_case_id)).resolves.toMatchObject({
      state: 'closed',
    });
    await expect(spool.status(opened.receipt_token)).resolves.toMatchObject({ state: 'closed' });
  });
});
