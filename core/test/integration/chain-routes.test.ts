import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, expect, test } from 'vitest';

import { registerChainRoutes } from '../../src/chain/routes.js';
import { decodeExtrinsicCall } from '../../src/chain/capture.js';
import { openEvidenceReader, openEvidenceWriter } from '../../src/evidence/database.js';

const roots: string[] = [];

afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });

test('serves decoded chain event data with its applied extrinsic', async () => {
  const root = await mkdtemp(join(tmpdir(), 'aan-chain-')); roots.push(root);
  const path = join(root, 'evidence.sqlite');
  const database = await openEvidenceWriter(path);
  const call = { pallet: 'gear', method: 'sendMessage', args: { payload: '0x0102', gas_limit: '100000', value: '9007199254740993' } };
  const registry = { createType: () => ({ method: { section: 'gear', method: 'sendMessage', argsDef: { payload: 'Bytes', gas_limit: 'u64', value: 'u128' }, args: ['0x0102', 100000, '9007199254740993'].map(value => ({ toPrimitive: () => value })) } }) } as unknown as Parameters<typeof decodeExtrinsicCall>[0];
  const decoded = decodeExtrinsicCall(registry, '0x1234');
  expect(JSON.parse(decoded.call_json!)).toEqual(call); expect(decoded.decode_reason).toBeNull();
  try {
    database.prepare('insert into chain_networks values (?, ?, ?, ?)').run('0x' + 'a'.repeat(64), 'Vara Network', 'wss://archive-rpc.vara.network', '2026-09-12T00:00:00.000Z');
    database.prepare('insert into chain_blocks values (?, ?, ?, ?, ?, ?, ?)').run('0x' + 'b'.repeat(64), '0x' + 'a'.repeat(64), 42, '2026-09-12T00:00:00.000Z', 11000, 'c'.repeat(64), '2026-09-12T00:00:00.000Z');
    database.prepare('insert into chain_extrinsics values (?, ?, ?, ?, ?)').run('0x' + 'b'.repeat(64), 1, JSON.stringify('0x1234'), decoded.call_json, decoded.decode_reason);
    database.prepare('insert into chain_events values (?, ?, ?, ?, ?, ?, ?, ?)').run('chain_' + 'b'.repeat(64) + '_0', '0x' + 'b'.repeat(64), 0, JSON.stringify({ applyExtrinsic: 1 }), 'gear', 'UserMessageSent', JSON.stringify([{ id: '0xmessage', payload: '0x01' }]), '0xmessage');
  } catch (error) { database.close(); throw error; }
  const server = Fastify(); const reader = await openEvidenceReader(path); server.addHook('onClose', async () => { reader.close(); }); registerChainRoutes(server, reader); await server.ready();
  try {
    const response = await server.inject('/v1/chain/events?message_id=0xmessage');
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([expect.objectContaining({ data: [{ id: '0xmessage', payload: '0x01' }], protocol_message_id: '0xmessage' })]);
    const detail = await server.inject('/v1/chain/events/chain_' + 'b'.repeat(64) + '_0');
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ phase: { applyExtrinsic: 1 }, extrinsic: { extrinsic_index: 1, data: '0x1234', call, decode_reason: null } });
    database.prepare('UPDATE chain_extrinsics SET call_json=NULL').run();
    expect((await server.inject('/v1/chain/events/chain_' + 'b'.repeat(64) + '_0')).json().extrinsic).toMatchObject({ data: '0x1234', call: null, decode_reason: 'not decoded yet' });
    const failure = decodeExtrinsicCall(registry, 'invalid');
    database.prepare('UPDATE chain_extrinsics SET decode_reason=?').run(failure.decode_reason);
    expect((await server.inject('/v1/chain/events/chain_' + 'b'.repeat(64) + '_0')).json().extrinsic.decode_reason).toBe('Call decode failed: Stored extrinsic is not hex');
  } finally { await server.close(); database.close(); }
});
