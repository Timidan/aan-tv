import type { FastifyInstance, FastifyRequest } from 'fastify';

import { sendCanonicalJson } from '../api/cache.js';
import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';
import type Database from 'better-sqlite3';

function positiveInteger(value: string, name: string, maximum: number): number {
  if (!/^[1-9][0-9]*$/.test(value)) throw new ApiProblem(400, 'invalid-request', name + ' must be a positive integer.');
  const number = Number(value);
  if (number > maximum) throw new ApiProblem(400, 'invalid-request', name + ' exceeded its maximum.');
  return number;
}

function nonNegativeInteger(value: string, name: string, maximum: number): number {
  if (!/^[0-9]+$/.test(value)) throw new ApiProblem(400, 'invalid-request', name + ' must be a non-negative integer.');
  const number = Number(value);
  if (number > maximum) throw new ApiProblem(400, 'invalid-request', name + ' exceeded its maximum.');
  return number;
}

function eventId(request: FastifyRequest): string {
  const params = request.params;
  if (params === null || typeof params !== 'object' || Array.isArray(params)
    || typeof (params as { id?: unknown }).id !== 'string' || !(params as { id: string }).id.startsWith('chain_')) {
    throw new ApiProblem(400, 'invalid-request', 'Chain event ID was invalid.');
  }
  return (params as { id: string }).id;
}

export function registerChainRoutes(server: FastifyInstance, database: Database.Database): void {
  server.get('/v1/chain/status', async (request, reply) => {
    stringQuery(request, new Set());
      const networks = database.prepare([
        'select genesis_hash, chain_name, rpc_url, first_seen_at from chain_networks order by first_seen_at desc',
      ].join(' ')).all();
      const ranges = database.prepare([
        'select run_id, from_block, to_block, state, error from chain_capture_ranges order by range_id desc limit 100',
      ].join(' ')).all();
      return sendCanonicalJson(request, reply, {
        schema_version: 1,
        source: { kind: 'finalized-archive-rpc', completeness: 'ranges-recorded-not-inferred' },
        networks, ranges,
      }, 'mutable');
  });

  server.get('/v1/chain/events', async (request, reply) => {
    const query = stringQuery(request, new Set(['from_block', 'to_block', 'pallet', 'event_name', 'message_id', 'limit', 'offset']));
    const limit = positiveInteger(query.limit ?? '50', 'limit', 100);
    const offset = query.offset ? nonNegativeInteger(query.offset, 'offset', 1_000_000) : 0;
    const filters: string[] = [];
    const values: Array<string | number> = [];
    if (query.from_block) { filters.push('b.block_number >= ?'); values.push(positiveInteger(query.from_block, 'from_block', Number.MAX_SAFE_INTEGER)); }
    if (query.to_block) { filters.push('b.block_number <= ?'); values.push(positiveInteger(query.to_block, 'to_block', Number.MAX_SAFE_INTEGER)); }
    if (query.from_block && query.to_block && Number(query.from_block) > Number(query.to_block)) {
      throw new ApiProblem(400, 'invalid-request', 'from_block cannot exceed to_block.');
    }
    for (const [key, column] of [['pallet', 'e.pallet'], ['event_name', 'e.event_name'], ['message_id', 'e.protocol_message_id']] as const) {
      if (query[key]) { if (query[key]!.length > 256) throw new ApiProblem(400, 'invalid-request', key + ' was too long.'); filters.push(column + ' = ?'); values.push(query[key]!); }
    }
      const where = filters.length ? 'where ' + filters.join(' and ') : '';
      const items = database.prepare([
        'select e.event_id, b.block_hash, b.block_number, b.block_time_iso, b.spec_version, b.metadata_sha256,',
        'e.event_index, e.phase_json, e.pallet, e.event_name, e.event_json, e.protocol_message_id',
        'from chain_events e join chain_blocks b on b.block_hash = e.block_hash', where,
        'order by b.block_number desc, e.event_index desc limit ? offset ?',
      ].join(' ')).all(...values, limit, offset).map((row) => {
        const { phase_json, event_json, ...event } = row as Record<string, unknown>;
        return { ...event, phase: JSON.parse(phase_json as string), data: JSON.parse(event_json as string) };
      });
      return sendCanonicalJson(request, reply, { schema_version: 1, items, limit, offset }, 'mutable');
  });

  server.get('/v1/chain/events/:id', async (request, reply) => {
    const id = eventId(request); stringQuery(request, new Set());
      const row = database.prepare([
        'select e.event_id, b.block_hash, b.block_number, b.block_time_iso, b.spec_version, b.metadata_sha256,',
        'e.event_index, e.phase_json, e.pallet, e.event_name, e.event_json, e.protocol_message_id',
        'from chain_events e join chain_blocks b on b.block_hash = e.block_hash where e.event_id = ?',
      ].join(' ')).get(id) as Record<string, unknown> | undefined;
      if (!row) throw new ApiProblem(404, 'not-found', 'Chain event was not found.');
      const phase = JSON.parse(row.phase_json as string) as { applyExtrinsic?: unknown };
      const extrinsicIndex = typeof phase.applyExtrinsic === 'number' ? phase.applyExtrinsic : null;
      const extrinsic = extrinsicIndex === null ? null : database.prepare([
        'select extrinsic_index, extrinsic_json, call_json, decode_reason from chain_extrinsics where block_hash = ? and extrinsic_index = ?',
      ].join(' ')).get(row.block_hash, extrinsicIndex) as { extrinsic_index: number; extrinsic_json: string; call_json: string | null; decode_reason: string | null } | undefined;
      const event = { ...row };
      delete event.phase_json;
      delete event.event_json;
      return sendCanonicalJson(request, reply, {
        schema_version: 1,
        ...event,
        phase,
        data: JSON.parse(row.event_json as string),
        extrinsic: extrinsic ? { extrinsic_index: extrinsic.extrinsic_index, data: JSON.parse(extrinsic.extrinsic_json), call: extrinsic.call_json ? JSON.parse(extrinsic.call_json) : null, decode_reason: extrinsic.call_json ? null : extrinsic.decode_reason ?? 'not decoded yet' } : null,
      }, 'mutable');
  });
}
