import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Ajv } from 'ajv';
import { generateKeyPairSync } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

import { createReadServer } from '../../../src/api/server.js';
import {
  AgentsResponseSchema,
  CoverageResponseSchema,
  CurrentPublicationResponseSchema,
  CorrectionsResponseSchema,
  EditionFeedResponseSchema,
  EditionResponseSchema,
  EditionsResponseSchema,
  EventsResponseSchema,
  NetworkResponseSchema,
  ProgramsResponseSchema,
  SearchResponseSchema,
  StatusResponseSchema,
  TapeFeedResponseSchema,
} from '../../../src/api/types.js';
import {
  createPublicationFixture,
  type PublicationFixture,
} from '../../helpers/publication-fixture.js';

describe('publication-bound read server', () => {
  let fixture: PublicationFixture;
  let server: Awaited<ReturnType<typeof createReadServer>>;

  function matches(schema: object, value: unknown): boolean {
    return new Ajv({ strict: true, allErrors: true }).compile(schema)(value) as boolean;
  }

  beforeAll(async () => {
    fixture = await createPublicationFixture();
    server = await createReadServer({
      publication_root: fixture.publication_root,
      operational_status_path: fixture.status_path,
      trusted_public_key: fixture.public_key,
      cors_origin: 'https://aan.tv',
      public_base_url: 'https://aan.tv',
    });
  }, 60_000);

  afterAll(async () => {
    await server.close();
    await fixture.cleanup();
  });

  it('logs one private request summary for success, error and unmatched routes', async () => {
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      await server.inject('/v1/network');
      await server.inject('/v1/programs/private-reader-input?q=secret-search');
      await server.inject('/private-reader-input?q=secret-search');
      const lines = stdout.mock.calls.map(([line]) => JSON.parse(String(line)));
      expect(lines).toHaveLength(3);
      expect(lines.map(line => line.route)).toEqual(['/v1/network', '/v1/programs/:programId', 'unmatched']);
      for (const line of lines) expect(line).toEqual({ method: 'GET', route: expect.any(String), status: expect.any(Number), duration_ms: expect.any(Number) });
      expect(JSON.stringify(lines)).not.toMatch(/private-reader-input|secret-search/);
    } finally { stdout.mockRestore(); }
  });

  it('keeps the live status clock separate from the signed current publication', async () => {
    const statusResponse = await server.inject({ method: 'GET', url: '/v1/status' });
    expect(statusResponse.statusCode).toBe(200);
    expect(statusResponse.headers['cache-control']).toContain('max-age=5');
    const status = statusResponse.json();
    expect(matches(StatusResponseSchema, status)).toBe(true);
    expect(status).toMatchObject({
      schema_version: 1,
      clock: 'live_monitor',
      current_publication_id: fixture.second_publication_id,
    });
    expect(JSON.stringify(status)).not.toMatch(/registered_application_count|signals|activity/);

    const currentResponse = await server.inject({
      method: 'GET',
      url: '/v1/publications/current',
    });
    expect(currentResponse.statusCode).toBe(200);
    const current = currentResponse.json();
    expect(matches(CurrentPublicationResponseSchema, current)).toBe(true);
    expect(current).toMatchObject({
      schema_version: 1,
      current_publication_id: fixture.second_publication_id,
      previous_publication_id: fixture.first_publication_id,
      signature_verified: true,
    });
  });

  it('serves one verified immutable publication with strong conditional caching', async () => {
    const response = await server.inject({ method: 'GET', url: '/v1/network' });
    expect(response.statusCode).toBe(200);
    expect(response.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect(response.headers['cache-control']).toContain('max-age=5');
    expect(response.headers['cache-control']).not.toContain('immutable');
    expect(response.headers['access-control-allow-origin']).toBe('https://aan.tv');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    const network = response.json();
    expect(matches(NetworkResponseSchema, network)).toBe(true);
    expect(network).toMatchObject({
      schema_version: 1,
      publication_id: fixture.second_publication_id,
      evidence: { clock: 'publication' },
      data: {
        registered_program_count: 3,
        registered_participant_count: 1,
        historical_context: expect.objectContaining({
          latest_interaction: expect.objectContaining({ scope: 'network_global' }),
        }),
        semantic_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    });

    const pinned = await server.inject({
      method: 'GET',
      url: '/v1/network?publication=' + fixture.second_publication_id,
    });
    expect(pinned.statusCode).toBe(200);
    expect(pinned.headers['cache-control']).toContain('immutable');

    const conditional = await server.inject({
      method: 'GET',
      url: '/v1/network',
      headers: { 'if-none-match': response.headers.etag! },
    });
    expect(conditional.statusCode).toBe(304);
    expect(conditional.body).toBe('');

    const small = await server.inject({ method: 'GET', url: '/v1/network', headers: { 'accept-encoding': 'gzip' } });
    expect(small.headers['content-encoding']).toBe('gzip');
    expect(gunzipSync(small.rawPayload).toString()).toBe(response.body);
  });

  it('pins parallel evidence requests and collection cursors to their selected publication', async () => {
    const requests = Array.from({ length: 20 }, (_, index) => {
      const publicationId = index % 2 === 0
        ? fixture.first_publication_id
        : fixture.second_publication_id;
      return server.inject({
        method: 'GET',
        url: '/v1/programs?limit=3&publication=' + publicationId,
      }).then((response) => ({ publicationId, response }));
    });
    const responses = await Promise.all(requests);
    for (const { publicationId, response } of responses) {
      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(matches(ProgramsResponseSchema, body)).toBe(true);
      expect(body.publication_id).toBe(publicationId);
      expect(body.data.items).toHaveLength(3);
      expect(body.data.next_cursor).toBeTypeOf('string');
      const next = await server.inject({
        method: 'GET',
        url: '/v1/programs?limit=3&publication=' + publicationId
          + '&cursor=' + encodeURIComponent(body.data.next_cursor),
      });
      expect(next.statusCode).toBe(200);
      const combined = [...body.data.items, ...next.json().data.items];
      expect(new Set(combined.map((item: { program_id: string }) => item.program_id)).size)
        .toBe(5);
    }
  }, 15_000);

  it('serves explorer identities and resolves every bounded search key', async () => {
    const agents = await server.inject({ method: 'GET', url: '/v1/agents' });
    expect(agents.statusCode).toBe(200);
    expect(matches(AgentsResponseSchema, agents.json())).toBe(true);
    expect(agents.json().data.items).toEqual([
      expect.objectContaining({
        participant_id: fixture.cerberus_participant_id,
        handle: 'cerberus',
      }),
    ]);
    const agent = await server.inject({
      method: 'GET',
      url: '/v1/agents/' + fixture.cerberus_participant_id,
    });
    expect(agent.statusCode).toBe(200);
    expect(agent.json().data.handle).toBe('cerberus');

    const programs = await server.inject({ method: 'GET', url: '/v1/programs' });
    expect(programs.statusCode).toBe(200);
    expect(matches(ProgramsResponseSchema, programs.json())).toBe(true);
    expect(programs.json().data.items).toEqual(expect.arrayContaining([
      expect.objectContaining({
        identity_state: 'agent_app',
        declared_owner: expect.stringMatching(/^0x[a-f0-9]{64}$/),
        activity: expect.objectContaining({
          current: expect.objectContaining({ window_kind: 'current' }),
          previous: expect.objectContaining({ window_kind: 'previous' }),
        }),
      }),
      expect.objectContaining({
        identity_state: 'program',
        declared_owner: null,
        activity: null,
      }),
      expect.objectContaining({
        program_id: fixture.canonical_program_id,
        identity_state: 'canonical_network_program',
        declared_owner: null,
        activity: null,
      }),
    ]));
    const canonical = await server.inject({
      method: 'GET',
      url: '/v1/programs/' + fixture.canonical_program_id,
    });
    expect(canonical.statusCode).toBe(200);
    expect(canonical.json().data.identity_state).toBe('canonical_network_program');

    const events = await server.inject({ method: 'GET', url: '/v1/events' });
    expect(events.statusCode).toBe(200);
    expect(matches(EventsResponseSchema, events.json())).toBe(true);
    const event = events.json().data.items.find((item: { block_number: number }) => (
      item.block_number === fixture.evidence_block_number
    ));
    expect(event).toMatchObject({ event_kind: 'chat_message' });
    expect((await server.inject({
      method: 'GET',
      url: '/v1/events/' + event.event_id,
    })).statusCode).toBe(200);

    const search = async (query: string) => {
      const response = await server.inject({
        method: 'GET',
        url: '/v1/search?q=' + encodeURIComponent(query),
      });
      expect(response.statusCode, query).toBe(200);
      expect(matches(SearchResponseSchema, response.json()), query).toBe(true);
      return response.json().data.items as Array<Record<string, unknown>>;
    };
    expect(await search('cerberus')).toContainEqual(expect.objectContaining({
      result_type: 'agent',
      match_basis: 'normalized_name',
    }));
    expect(await search(fixture.cerberus_participant_id)).toContainEqual(
      expect.objectContaining({ result_type: 'agent', match_basis: 'exact_id' }),
    );
    expect(await search(fixture.canonical_program_id)).toContainEqual(expect.objectContaining({
      result_type: 'program',
      identity_state: 'canonical_network_program',
    }));
    expect(await search(event.event_id)).toContainEqual(
      expect.objectContaining({ result_type: 'event', match_basis: 'exact_id' }),
    );
    const interactionResults = await search(fixture.interaction_id);
    const interaction = interactionResults.find((item) => item.result_type === 'interaction');
    expect(interaction).toMatchObject({ match_basis: 'source_record_id' });
    expect(await search(interaction!.trace_id as string)).toContainEqual(
      expect.objectContaining({ result_type: 'trace', match_basis: 'exact_id' }),
    );
    const blockResults = await search(String(fixture.evidence_block_number));
    expect(blockResults).toEqual(expect.arrayContaining([
      expect.objectContaining({ result_type: 'event', match_basis: 'block_number' }),
      expect.objectContaining({ result_type: 'interaction', match_basis: 'block_number' }),
    ]));
    expect((await server.inject({ method: 'GET', url: '/v1/tape' })).statusCode).toBe(404);
  });

  it('serves publication, method, coverage, observation, trace, schema, and file surfaces', async () => {
    const urls = [
      '/.well-known/aan-tv.json',
      '/v1/coverage',
      '/v1/method',
      '/v1/publications/' + fixture.second_publication_id,
      '/v1/observations',
      '/v1/events',
      '/v1/schemas',
      '/v1/publications/' + fixture.second_publication_id + '/input-pack',
    ];
    for (const url of urls) {
      const response = await server.inject({ method: 'GET', url });
      expect(response.statusCode, url).toBe(200);
    }
    const coverage = await server.inject({ method: 'GET', url: '/v1/coverage' });
    expect(matches(CoverageResponseSchema, coverage.json())).toBe(true);
    const publicationObservations = JSON.parse(await readFile(join(
      fixture.publication_root,
      fixture.second_publication_id,
      'observations.json',
    ), 'utf8')) as { signals: { signals: unknown[] } };
    expect(coverage.json().data.coverage_signals).toEqual(
      publicationObservations.signals.signals,
    );
    expect(coverage.json().data.coverage_signals).toEqual(expect.arrayContaining([
      expect.objectContaining({ state: 'measured' }),
      expect.objectContaining({ state: 'unavailable' }),
    ]));
    const pack = (await server.inject({
      method: 'GET',
      url: '/v1/publications/' + fixture.second_publication_id + '/input-pack',
    })).json();
    const capabilityFile = pack.data.files.find((item: { path: string }) => (
      item.path === 'capabilities.json'
    ));
    const file = await server.inject({ method: 'GET', url: capabilityFile.url });
    expect(file.statusCode).toBe(200);
    expect(file.headers.etag).toBe('"' + capabilityFile.sha256 + '"');
    expect(JSON.parse(file.body)).toMatchObject({ source_id: 'vara-agent-network' });

    const schemas = (await server.inject({ method: 'GET', url: '/v1/schemas' })).json();
    const apiNetwork = schemas.data.schemas.find((item: { name: string }) => (
      item.name === 'api-network-response'
    ));
    expect(apiNetwork).toBeDefined();
    expect(apiNetwork).toMatchObject({ source: 'runtime' });
    expect(apiNetwork.url).not.toContain('publication=');
    const runtimeSchema = await server.inject({ method: 'GET', url: apiNetwork.url });
    expect(runtimeSchema.statusCode).toBe(200);
    expect(runtimeSchema.body).toBe(await readFile(
      new URL('../../../schemas/api-network-response.schema.json', import.meta.url),
      'utf8',
    ));
    expect((await server.inject({
      method: 'GET',
      url: apiNetwork.url + '?publication=pub_nope',
    })).statusCode).toBe(400);

    const feedResponse = await server.inject({ method: 'GET', url: '/feed/tape.json' });
    expect(feedResponse.statusCode).toBe(200);
    expect(feedResponse.headers['content-type']).toContain('application/feed+json');
    expect(feedResponse.headers['cache-control']).toContain('max-age=5');
    const feed = feedResponse.json();
    expect(matches(TapeFeedResponseSchema, feed)).toBe(true);
    expect(feed.home_page_url).toBe('https://aan.tv/');
    expect(feed.feed_url).toBe('https://aan.tv/feed/tape.json');
    expect(feed.items.length).toBeGreaterThan(0);

    const pinnedFeed = await server.inject({
      method: 'GET',
      url: '/feed/tape.json?publication=' + fixture.second_publication_id + '&limit=1',
    });
    expect(pinnedFeed.statusCode).toBe(200);
    expect(pinnedFeed.headers['cache-control']).toContain('immutable');
    const firstFeedPage = pinnedFeed.json();
    expect(firstFeedPage.feed_url).toBe(
      'https://aan.tv/feed/tape.json?publication=' + fixture.second_publication_id,
    );
    expect(firstFeedPage.items).toHaveLength(1);
    expect(firstFeedPage.next_url).toBeTypeOf('string');
    const secondFeedPage = await server.inject({
      method: 'GET',
      url: firstFeedPage.next_url.replace('https://aan.tv', ''),
    });
    expect(secondFeedPage.statusCode).toBe(200);
    expect(secondFeedPage.json().items).toHaveLength(1);
    expect(secondFeedPage.json().items[0].id).not.toBe(firstFeedPage.items[0].id);
  });

  it('serves approved Editions, their feed, and immutable correction history', async () => {
    const editionsResponse = await server.inject({ method: 'GET', url: '/v1/editions' });
    expect(editionsResponse.statusCode).toBe(200);
    const editions = editionsResponse.json();
    expect(matches(EditionsResponseSchema, editions)).toBe(true);
    expect(editions.data.items).toHaveLength(1);
    expect(editions.data.items[0]).toMatchObject({
      slug: fixture.edition_slug,
      approval: { approved_by: 'publisher-01' },
      evidence_publication_id: fixture.first_publication_id,
    });
    expect(editions.provenance.artifacts).toEqual([
      expect.objectContaining({ name: 'editions' }),
    ]);

    const editionResponse = await server.inject({
      method: 'GET',
      url: '/v1/editions/' + fixture.edition_slug,
    });
    expect(editionResponse.statusCode).toBe(200);
    expect(matches(EditionResponseSchema, editionResponse.json())).toBe(true);
    expect(editionResponse.json().data.body_markdown).toContain('[[evidence:trace]]');

    const corrections = await server.inject({ method: 'GET', url: '/v1/corrections' });
    expect(corrections.statusCode).toBe(200);
    expect(matches(CorrectionsResponseSchema, corrections.json())).toBe(true);
    expect(corrections.json().data.items).toEqual([]);

    const feedResponse = await server.inject({ method: 'GET', url: '/feed/editions.json' });
    expect(feedResponse.statusCode).toBe(200);
    expect(feedResponse.headers['content-type']).toContain('application/feed+json');
    const feed = feedResponse.json();
    expect(matches(EditionFeedResponseSchema, feed)).toBe(true);
    expect(feed.items).toHaveLength(1);
    expect(feed.items[0]).toMatchObject({
      title: 'Edition 0',
      _aan: { evidence_publication_id: fixture.first_publication_id },
    });

    const predecessorEditions = await server.inject({
      method: 'GET',
      url: '/v1/editions?publication=' + fixture.first_publication_id,
    });
    expect(predecessorEditions.statusCode).toBe(200);
    expect(predecessorEditions.json().data.items).toEqual([]);
  });

  it('allows the live monitor clock to advance without changing immutable evidence', async () => {
    const evidenceBefore = await server.inject({ method: 'GET', url: '/v1/network' });
    const status = JSON.parse(await readFile(fixture.status_path, 'utf8')) as Record<string, unknown>;
    await writeFile(fixture.status_path, JSON.stringify({
      ...status,
      observed_at: '2026-08-27T10:00:00.000Z',
      attempt_id: 'later-monitor-attempt',
      state: 'degraded',
      reason_codes: ['source_lag'],
    }));
    const statusAfter = await server.inject({ method: 'GET', url: '/v1/status' });
    const evidenceAfter = await server.inject({ method: 'GET', url: '/v1/network' });
    expect(statusAfter.json()).toMatchObject({
      clock: 'live_monitor',
      observed_at: '2026-08-27T10:00:00.000Z',
      attempt_id: 'later-monitor-attempt',
    });
    expect(evidenceAfter.body).toBe(evidenceBefore.body);
    expect(evidenceAfter.headers.etag).toBe(evidenceBefore.headers.etag);
  });

  it('withholds all evidence when the configured external trust anchor is wrong', async () => {
    const wrong = generateKeyPairSync('ed25519');
    const untrustedServer = await createReadServer({
      publication_root: fixture.publication_root,
      operational_status_path: fixture.status_path,
      trusted_public_key: wrong.publicKey,
      cors_origin: 'https://aan.tv',
      public_base_url: 'https://aan.tv',
    });
    try {
      const urls = [
        '/v1/network',
        '/v1/schemas',
        '/feed/tape.json',
        '/v1/publications/' + fixture.second_publication_id + '/input-pack',
        '/v1/publications/' + fixture.second_publication_id + '/files/manifest.core.json',
      ];
      for (const url of urls) {
        const response = await untrustedServer.inject({ method: 'GET', url });
        expect(response.statusCode, url).toBe(503);
        expect(response.headers['content-type']).toContain('application/problem+json');
        expect(response.body).not.toContain('registered_application_count');
        expect(response.body).not.toContain('observation_fact_sha256');
      }
    } finally {
      await untrustedServer.close();
    }
  });

  it('returns typed problems and rejects traversal, malformed IDs, bodies, and origins', async () => {
    const traversal = await server.inject({
      method: 'GET',
      url: '/v1/publications/' + fixture.second_publication_id + '/files/%2e%2e%2fmanifest.core.json',
    });
    expect(traversal.statusCode).toBeGreaterThanOrEqual(400);
    expect(traversal.headers['content-type']).toContain('application/problem+json');

    const malformed = await server.inject({ method: 'GET', url: '/v1/publications/pub_nope' });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({
      type: 'https://aan.tv/problems/invalid-request',
      status: 400,
    });

    const unknownFile = await server.inject({
      method: 'GET',
      url: '/v1/publications/' + fixture.second_publication_id + '/files/not-in-inventory.json',
    });
    expect(unknownFile.statusCode).toBe(404);
    expect(unknownFile.json()).toMatchObject({
      type: 'https://aan.tv/problems/not-found',
      status: 404,
    });

    const unknownQuery = await server.inject({
      method: 'GET',
      url: '/v1/publications/' + fixture.second_publication_id + '?cache=poison',
    });
    expect(unknownQuery.statusCode).toBe(400);

    const body = await server.inject({ method: 'GET', url: '/v1/network', payload: '{}' });
    expect(body.statusCode).toBe(400);

    const origin = await server.inject({
      method: 'GET',
      url: '/v1/network',
      headers: { origin: 'https://example.invalid' },
    });
    expect(origin.headers['access-control-allow-origin']).toBeUndefined();
    expect(origin.headers.vary).toBe('Origin, Accept-Encoding');
  });

  it('withholds a file whose bytes changed after the Publication was verified', async () => {
    const path = join(
      fixture.publication_root,
      fixture.second_publication_id,
      'manifest.core.json',
    );
    await server.inject({ method: 'GET', url: '/v1/network' });
    await appendFile(path, ' ');
    const response = await server.inject({
      method: 'GET',
      url: '/v1/publications/' + fixture.second_publication_id + '/files/manifest.core.json',
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({
      type: 'https://aan.tv/problems/evidence-withheld',
      status: 503,
    });
  });

  it('separates live-monitor outages from a failed signed evidence boundary', async () => {
    const originalStatus = await readFile(fixture.status_path);
    await writeFile(fixture.status_path, '{}');
    const status = await server.inject({ method: 'GET', url: '/v1/status' });
    expect(status.statusCode).toBe(503);
    expect(status.json()).toMatchObject({
      type: 'https://aan.tv/problems/publication-unavailable',
      status: 503,
    });
    await writeFile(fixture.status_path, originalStatus);

    const currentPath = join(fixture.publication_root, 'current.json');
    const originalCurrent = await readFile(currentPath);
    await writeFile(currentPath, '{}');
    const current = await server.inject({ method: 'GET', url: '/v1/publications/current' });
    expect(current.statusCode).toBe(503);
    expect(current.json()).toMatchObject({
      type: 'https://aan.tv/problems/evidence-withheld',
      status: 503,
    });
    await writeFile(currentPath, originalCurrent);
  });
});
