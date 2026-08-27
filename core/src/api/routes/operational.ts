import { readFile } from 'node:fs/promises';

import { Value } from '@sinclair/typebox/value';
import type { FastifyInstance } from 'fastify';

import { OperationalStatusSchema } from '../../contracts/index.js';
import type { PublicationReader } from '../context.js';
import { sendCanonicalJson } from '../cache.js';
import { ApiProblem } from '../errors.js';
import { noQuery } from './shared.js';

export function registerOperationalRoutes(
  server: FastifyInstance,
  input: { reader: PublicationReader; operational_status_path: string },
): void {
  server.get('/.well-known/aan-tv.json', (request, reply) => {
    noQuery(request);
    return sendCanonicalJson(request, reply, {
      schema_version: 1,
      name: 'AAN-TV',
      product: 'Vara agent observatory and interaction explainer',
      official_vara_product: false,
      api_version: 'v1',
      api_base: '/v1',
      openapi_url: '/v1/openapi.json',
      current_publication_url: '/v1/publications/current',
      status_url: '/v1/status',
    }, 'mutable');
  });

  server.get('/v1/status', async (request, reply) => {
    noQuery(request);
    let status: unknown;
    try {
      status = JSON.parse(await readFile(input.operational_status_path, 'utf8')) as unknown;
    } catch {
      throw new ApiProblem(503, 'publication-unavailable', 'Live Monitor Status is unavailable.');
    }
    if (!Value.Check(OperationalStatusSchema, status)) {
      throw new ApiProblem(503, 'publication-unavailable', 'Live Monitor Status failed its contract.');
    }
    return sendCanonicalJson(request, reply, { ...status, clock: 'live_monitor' }, 'mutable');
  });

  server.get('/v1/publications/current', async (request, reply) => {
    noQuery(request);
    let current;
    try {
      current = await input.reader.currentIndex();
    } catch {
      throw new ApiProblem(
        503,
        'publication-unavailable',
        'The signed current Publication index is unavailable.',
      );
    }
    return sendCanonicalJson(request, reply, {
      schema_version: 1,
      current_publication_id: current.index.current_publication_id,
      previous_publication_id: current.index.previous_publication_id,
      promoted_at: current.index.promoted_at,
      signature_verified: true,
      index: current,
    }, 'mutable');
  });
}
