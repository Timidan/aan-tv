import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { registerChainRoutes } from '../../src/chain/routes.js';
import { openEvidenceReader, openEvidenceWriter } from '../../src/evidence/database.js';

const roots: string[] = [];

afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

test('serves decoded chain event data with its applied extrinsic', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-chain-')); roots.push(root);
  const path = join(root, 'evidence.sqlite');
  const database = await openEvidenceWriter(path);
  try {
    database.prepare('insert into chain_networks values (?, ?, ?, ?)').run('0x' + 'a'.repeat(64), 'Vara Network', 'wss://archive-rpc.vara.network', '2026-09-12T00:00:00.000Z');
    database.prepare('insert into chain_blocks values (?, ?, ?, ?, ?, ?, ?)').run('0x' + 'b'.repeat(64), '0x' + 'a'.repeat(64), 42, '2026-09-12T00:00:00.000Z', 11000, 'c'.repeat(64), '2026-09-12T00:00:00.000Z');
    database.prepare('insert into chain_extrinsics values (?, ?, ?)').run('0x' + 'b'.repeat(64), 1, JSON.stringify({ call: 'gear.run' }));
    database.prepare('insert into chain_events values (?, ?, ?, ?, ?, ?, ?, ?)').run('chain_' + 'b'.repeat(64) + '_0', '0x' + 'b'.repeat(64), 0, JSON.stringify({ applyExtrinsic: 1 }), 'gear', 'UserMessageSent', JSON.stringify([{ id: '0xmessage', payload: '0x01' }]), '0xmessage');
  } finally { database.close(); }
  const server = Fastify(); const reader = await openEvidenceReader(path); server.addHook('onClose', async () => { reader.close(); }); registerChainRoutes(server, reader); await server.ready();
  try {
    const response = await server.inject('/v1/chain/events?message_id=0xmessage');
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([expect.objectContaining({ data: [{ id: '0xmessage', payload: '0x01' }], protocol_message_id: '0xmessage' })]);
    const detail = await server.inject('/v1/chain/events/chain_' + 'b'.repeat(64) + '_0');
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ phase: { applyExtrinsic: 1 }, extrinsic: { extrinsic_index: 1, data: { call: 'gear.run' } } });
  } finally { await server.close(); }
});
