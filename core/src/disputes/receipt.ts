import { createHash, createHmac, randomBytes } from 'node:crypto';

import { Value } from '@sinclair/typebox/value';

import { ReceiptTokenSchema } from './types.js';

export type RandomBytes = (bytes: number) => Uint8Array;

function exactRandom(random: RandomBytes, bytes: number): Buffer {
  const value = Buffer.from(random(bytes));
  if (value.length !== bytes) throw new Error('Random source returned an invalid byte count');
  return value;
}

export function receiptToken(random: RandomBytes = randomBytes): string {
  return 'receipt_' + exactRandom(random, 32).toString('base64url');
}

export function receiptStorageKey(token: string): string {
  if (!Value.Check(ReceiptTokenSchema, token)) throw new Error('Receipt token was invalid');
  return createHash('sha256').update('aan-tv/dispute-receipt/v1\0' + token).digest('hex');
}

export function publicCaseId(random: RandomBytes = randomBytes): string {
  return 'case_' + exactRandom(random, 16).toString('hex');
}

export function rotatingIpHash(
  secret: Uint8Array,
  ipAddress: string,
  observedAt: string,
): string {
  if (secret.length < 32) throw new Error('Dispute rate-limit secret must contain at least 256 bits');
  const day = observedAt.slice(0, 10);
  return createHmac('sha256', secret)
    .update('aan-tv/dispute-ip/v1\0' + day + '\0' + ipAddress)
    .digest('hex');
}
