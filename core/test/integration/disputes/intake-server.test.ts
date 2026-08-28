import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { createIntakeServer } from '../../../src/disputes/server.js';
import { removeTree } from '../../helpers/remove-tree.js';

const roots: string[] = [];

const payload = {
  schema_version: 1,
  target: { kind: 'trace', id: 'trace_' + 'a'.repeat(64) },
  reason: 'missing_context',
  supporting_text: 'A source-backed contextual fact appears to be missing.',
  supporting_urls: [],
  private_contact: null,
  honeypot: '',
};

describe('narrow dispute intake server', () => {
  afterEach(async () => {
    await Promise.all(roots.splice(0).map(removeTree));
  });

  it('accepts strict JSON, returns a private receipt, and exposes only receipt status', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-intake-server-'));
    roots.push(root);
    const server = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32, 0x33),
      cors_origin: 'https://aan.tv',
      now: () => new Date('2026-08-27T12:00:00.000Z'),
      random_bytes: (bytes) => Buffer.alloc(bytes, 0x44),
    });
    try {
      const response = await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json', origin: 'https://aan.tv' },
        payload,
        remoteAddress: '203.0.113.10',
      });
      expect(response.statusCode).toBe(202);
      expect(response.headers['access-control-allow-origin']).toBe('https://aan.tv');
      const receipt = response.json();
      expect(receipt.receipt_token).toMatch(/^receipt_/);
      expect(JSON.stringify(receipt)).not.toMatch(/supporting|contact|ip_hash/);

      const status = await server.inject({
        method: 'GET',
        url: '/intake/v1/disputes/' + receipt.receipt_token + '/status',
      });
      expect(status.statusCode).toBe(200);
      expect(status.json()).toEqual(receipt);

      const contract = await server.inject({
        method: 'GET',
        url: '/intake/v1/openapi.json',
      });
      expect(contract.statusCode).toBe(200);
      expect(contract.json()).toMatchObject({
        openapi: '3.1.0',
        paths: { '/intake/v1/disputes': {} },
      });
    } finally {
      await server.close();
    }
  });

  it('rejects form bodies, cross-site requests, honeypots, and oversized JSON', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-intake-reject-'));
    roots.push(root);
    const server = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32, 0x55),
      cors_origin: 'https://aan.tv',
    });
    try {
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        payload: 'reason=nope',
      })).statusCode).toBe(415);
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
        },
        payload,
      })).statusCode).toBe(403);
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json' },
        payload: { ...payload, honeypot: 'robot' },
      })).statusCode).toBe(400);
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json' },
        payload: {
          ...payload,
          supporting_urls: ['https://one.example', 'https://two.example', 'https://three.example'],
        },
      })).statusCode).toBe(400);
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json' },
        payload: { ...payload, supporting_urls: ['http://not-https.example'] },
      })).statusCode).toBe(400);
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json' },
        payload: { ...payload, supporting_text: 'x'.repeat(17_000) },
      })).statusCode).toBe(413);
    } finally {
      await server.close();
    }
  });

  it('limits repeated submissions without making an existing receipt unreadable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-intake-limit-'));
    roots.push(root);
    const server = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32, 0x77),
      cors_origin: 'https://aan.tv',
    });
    try {
      const receipts = [];
      for (let index = 0; index < 5; index += 1) {
        const response = await server.inject({
          method: 'POST',
          url: '/intake/v1/disputes',
          headers: { 'content-type': 'application/json', origin: 'https://aan.tv' },
          payload,
          remoteAddress: '203.0.113.11',
        });
        expect(response.statusCode).toBe(202);
        receipts.push(response.json());
      }
      const limited = await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json', origin: 'https://aan.tv' },
        payload,
        remoteAddress: '203.0.113.11',
      });
      expect(limited.statusCode).toBe(429);
      const status = await server.inject({
        method: 'GET',
        url: '/intake/v1/disputes/' + receipts[0]!.receipt_token + '/status',
      });
      expect(status.statusCode).toBe(200);
    } finally {
      await server.close();
    }
  });

  it('trusts forwarded client addresses only from the loopback reverse proxy', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-intake-proxy-'));
    roots.push(root);
    const server = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32, 0x79),
      cors_origin: 'https://aan.tv',
    });
    try {
      for (let index = 0; index < 5; index += 1) {
        const response = await server.inject({
          method: 'POST',
          url: '/intake/v1/disputes',
          headers: {
            'content-type': 'application/json',
            origin: 'https://aan.tv',
            'x-forwarded-for': '203.0.113.41',
          },
          payload,
          remoteAddress: '127.0.0.1',
        });
        expect(response.statusCode).toBe(202);
      }
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: {
          'content-type': 'application/json',
          origin: 'https://aan.tv',
          'x-forwarded-for': '203.0.113.42',
        },
        payload,
        remoteAddress: '127.0.0.1',
      })).statusCode).toBe(202);

      for (let index = 0; index < 5; index += 1) {
        expect((await server.inject({
          method: 'POST',
          url: '/intake/v1/disputes',
          headers: {
            'content-type': 'application/json',
            origin: 'https://aan.tv',
            'x-forwarded-for': `203.0.113.${60 + index}`,
          },
          payload,
          remoteAddress: '198.51.100.50',
        })).statusCode).toBe(202);
      }
      expect((await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: {
          'content-type': 'application/json',
          origin: 'https://aan.tv',
          'x-forwarded-for': '203.0.113.99',
        },
        payload,
        remoteAddress: '198.51.100.50',
      })).statusCode).toBe(429);
    } finally {
      await server.close();
    }
  });

  it('stores submitted HTTPS references without fetching them', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-intake-no-fetch-'));
    roots.push(root);
    const fetch = vi.spyOn(globalThis, 'fetch');
    const server = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32, 0x78),
      cors_origin: 'https://aan.tv',
    });
    try {
      const response = await server.inject({
        method: 'POST',
        url: '/intake/v1/disputes',
        headers: { 'content-type': 'application/json', origin: 'https://aan.tv' },
        payload: { ...payload, supporting_urls: ['https://example.com/private-reference'] },
        remoteAddress: '203.0.113.12',
      });
      expect(response.statusCode).toBe(202);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
      await server.close();
    }
  });
});
