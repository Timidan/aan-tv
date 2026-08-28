import { describe, expect, it } from 'vitest';

import {
  publicCaseId,
  receiptStorageKey,
  receiptToken,
  rotatingIpHash,
} from '../../../src/disputes/receipt.js';

describe('dispute receipt identities', () => {
  it('uses at least 128 random bits without exposing the storage key', () => {
    const token = receiptToken(() => Buffer.alloc(32, 0xab));
    expect(token).toMatch(/^receipt_[A-Za-z0-9_-]{43}$/);
    expect(receiptStorageKey(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(receiptStorageKey(token)).not.toContain(token);
  });

  it('uses the runtime random source to produce distinct receipt capabilities', () => {
    const tokens = new Set(Array.from({ length: 256 }, () => receiptToken()));
    expect(tokens.size).toBe(256);
    expect([...tokens].every((token) => /^receipt_[A-Za-z0-9_-]{43}$/.test(token))).toBe(true);
  });

  it('creates a separate non-enumerable public case ID', () => {
    const caseId = publicCaseId(() => Buffer.alloc(16, 0xcd));
    expect(caseId).toMatch(/^case_[a-f0-9]{32}$/);
    expect(caseId).not.toContain('receipt');
  });

  it('rotates abuse hashes daily and never returns the raw address', () => {
    const secret = Buffer.alloc(32, 0xef);
    const first = rotatingIpHash(secret, '203.0.113.8', '2026-08-27T12:00:00.000Z');
    const sameDay = rotatingIpHash(secret, '203.0.113.8', '2026-08-27T23:59:59.000Z');
    const nextDay = rotatingIpHash(secret, '203.0.113.8', '2026-08-28T00:00:00.000Z');
    expect(first).toBe(sameDay);
    expect(first).not.toBe(nextDay);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toContain('203.0.113.8');
  });
});
