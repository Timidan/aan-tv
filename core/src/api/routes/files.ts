import { basename } from 'node:path';

import type { FastifyInstance } from 'fastify';

import { sha256Bytes } from '../../capture/files.js';
import { compareText } from '../../evidence/canonical.js';
import type { PublicationReader } from '../context.js';
import { sendBytes, sendCanonicalJson, sendImmutableBytes } from '../cache.js';
import { ApiProblem } from '../errors.js';
import { renderOpenApiDocument } from '../openapi.js';
import { paginateByKey } from '../pagination.js';
import { renderSchemaJson } from '../schema-json.js';
import { ApiSchemas } from '../types.js';
import {
  evidenceCachePolicy,
  evidenceEnvelope,
  noQuery,
  orderedObservations,
  pageQuery,
  publicationQuery,
  selectedFor,
} from './shared.js';

function fileUrl(publicationId: string, path: string): string {
  return '/v1/publications/' + publicationId + '/files/'
    + path.split('/').map(encodeURIComponent).join('/');
}

function contentType(path: string): string {
  if (path.endsWith('.json')) return 'application/json; charset=utf-8';
  if (path.endsWith('.graphql')) return 'application/graphql; charset=utf-8';
  return 'application/octet-stream';
}

const RuntimeSchemas = new Map(Object.entries(ApiSchemas).map(([name, schema]) => {
  const publicName = 'api-' + name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const bytes = Buffer.from(renderSchemaJson(schema));
  return [publicName, { bytes, sha256: sha256Bytes(bytes) }] as const;
}));

export function registerFileRoutes(
  server: FastifyInstance,
  reader: PublicationReader,
  input: { public_base_url: string },
): void {
  server.get('/v1/openapi.json', (request, reply) => {
    noQuery(request);
    return sendCanonicalJson(request, reply, renderOpenApiDocument(), 'mutable');
  });

  server.get('/v1/publications/:publicationId/input-pack', async (request, reply) => {
    noQuery(request);
    const { publicationId } = request.params as { publicationId?: string };
    const selected = await selectedFor(reader, publicationId);
    const files = selected.input_pack.entries.map((entry) => ({
      ...entry,
      url: fileUrl(selected.publication_id, 'input-pack/' + entry.path),
    }));
    const inventoryEntry = selected.files.get('input-pack/checksums.json');
    if (!inventoryEntry) {
      throw new ApiProblem(
        503,
        'publication-unavailable',
        'Verified Publication omitted its input-pack inventory.',
      );
    }
    files.push({
      path: 'checksums.json',
      sha256: inventoryEntry.sha256,
      bytes: inventoryEntry.bytes,
      url: fileUrl(selected.publication_id, 'input-pack/checksums.json'),
    });
    return sendCanonicalJson(request, reply, evidenceEnvelope(selected, [], {
      inventory: selected.input_pack,
      files,
    }), 'immutable');
  });

  server.get('/v1/schemas', async (request, reply) => {
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const publicationSchemas = [...selected.files.values()]
      .filter((entry) => entry.path.startsWith('schemas/') && entry.path.endsWith('.schema.json'))
      .map((entry) => ({
        name: basename(entry.path, '.schema.json'),
        version: 1,
        source: 'publication' as const,
        sha256: entry.sha256,
        bytes: entry.bytes,
        url: fileUrl(selected.publication_id, entry.path),
      }));
    const runtimeSchemas = [...RuntimeSchemas.entries()].map(([name, entry]) => ({
      name,
      version: 1 as const,
      source: 'runtime' as const,
      sha256: entry.sha256,
      bytes: entry.bytes.length,
      url: '/v1/schemas/' + name + '/1',
    }));
    const schemas = [...publicationSchemas, ...runtimeSchemas]
      .sort((left, right) => compareText(left.name, right.name));
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, [], { schemas }),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/schemas/:name/:version', async (request, reply) => {
    const { name, version } = request.params as { name?: string; version?: string };
    if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || version !== '1') {
      throw new ApiProblem(400, 'invalid-request', 'Schema name or version was invalid.');
    }
    const publication = publicationQuery(request);
    const runtimeSchema = RuntimeSchemas.get(name);
    if (runtimeSchema) {
      if (publication) {
        throw new ApiProblem(
          400,
          'invalid-request',
          'Runtime schemas do not accept a Publication pin.',
        );
      }
      return sendImmutableBytes(
        request,
        reply,
        runtimeSchema.bytes,
        runtimeSchema.sha256,
        'application/schema+json; charset=utf-8',
      );
    }
    const selected = await selectedFor(reader, publication);
    const path = 'schemas/' + name + '.schema.json';
    let file;
    try {
      file = await reader.readVerifiedFile(selected, path);
    } catch (error) {
      if (/not in the verified inventory/i.test(String(error))) {
        throw new ApiProblem(404, 'not-found', 'Schema was not found in this Publication.');
      }
      throw new ApiProblem(
        503,
        'publication-unavailable',
        'Verified Publication schema bytes are unavailable.',
      );
    }
    reply.header('x-aan-publication-id', selected.publication_id);
    reply.header('x-aan-evidence-cutoff-block', String(selected.manifest.evidence.cutoff_block));
    return sendBytes(
      request,
      reply,
      file.bytes,
      file.entry.sha256,
      contentType(path),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/publications/:publicationId/files/*', async (request, reply) => {
    noQuery(request);
    const { publicationId, '*': path } = request.params as {
      publicationId?: string;
      '*'?: string;
    };
    if (!publicationId || !/^pub_[a-f0-9]{64}$/.test(publicationId) || !path) {
      throw new ApiProblem(400, 'invalid-request', 'Publication file request was invalid.');
    }
    const selected = await selectedFor(reader, publicationId);
    let file;
    try {
      file = await reader.readVerifiedFile(selected, path);
    } catch (error) {
      if (/not in the verified inventory|path was invalid/i.test(String(error))) {
        throw new ApiProblem(404, 'not-found', 'Publication file was not found.');
      }
      throw new ApiProblem(
        503,
        'publication-unavailable',
        'Verified Publication file bytes are unavailable.',
      );
    }
    reply.header('x-aan-publication-id', selected.publication_id);
    return sendImmutableBytes(request, reply, file.bytes, file.entry.sha256, contentType(path));
  });

  server.get('/feed/tape.json', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    const observations = orderedObservations(selected);
    let page;
    try {
      page = paginateByKey(observations, {
        publication_id: selected.publication_id,
        collection: 'tape-feed',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (observation) => observation.observation_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    const feedUrl = input.public_base_url + '/feed/tape.json'
      + (query.publication ? '?publication=' + selected.publication_id : '');
    const feed = {
      version: 'https://jsonfeed.org/version/1.1',
      title: 'AAN-TV Tape',
      home_page_url: input.public_base_url + '/',
      feed_url: feedUrl,
      ...(page.next_cursor ? {
        next_url: input.public_base_url + '/feed/tape.json?publication='
          + selected.publication_id + '&limit=' + query.limit
          + '&cursor=' + encodeURIComponent(page.next_cursor),
      } : {}),
      _aan: {
        schema_version: 1,
        publication_id: selected.publication_id,
        evidence_cutoff_block: selected.manifest.evidence.cutoff_block,
        evidence_observed_at: selected.manifest.evidence.observed_at,
      },
      items: page.items.map((observation) => ({
        id: observation.observation_id,
        date_published: observation.event.timestamp_iso,
        content_text: 'Queued-message Observation from '
          + observation.caller.raw_address + ' to ' + observation.callee.raw_address + '.',
        _aan: {
          observation_id: observation.observation_id,
          source_record_id: observation.source_record_id,
          observation_fact_sha256: observation.observation_fact_sha256,
        },
      })),
    };
    return sendCanonicalJson(
      request,
      reply,
      feed,
      evidenceCachePolicy(query.publication),
      'application/feed+json; charset=utf-8',
    );
  });
}
