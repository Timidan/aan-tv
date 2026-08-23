import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { SourceCapabilityContractSchema } from '../../src/contracts/index.js';
import {
  probeVaraSource,
  type SourceAdapter,
  type SourceRequest,
  type SourceResponse,
} from '../../src/capture/index.js';

const encoder = new TextEncoder();

function jsonResponse(requestId: string, value: unknown): SourceResponse {
  return {
    request_id: requestId,
    url: 'https://fixture.invalid/' + requestId,
    status: 200,
    captured_at: '2026-08-23T18:13:54.000Z',
    headers: { 'content-type': 'application/json' },
    body: encoder.encode(JSON.stringify(value)),
  };
}

class FixtureAdapter implements SourceAdapter {
  readonly calls: SourceRequest[] = [];

  constructor(private readonly responses: ReadonlyMap<string, SourceResponse>) {}

  async request(request: SourceRequest): Promise<SourceResponse> {
    this.calls.push(request);
    const response = this.responses.get(request.request_id);
    if (!response) throw new Error('Missing fixture: ' + request.request_id);
    return response;
  }
}

function schemaField(
  name: string,
  scalar: string,
  nonNull: boolean,
  includeType = true,
): unknown {
  if (!includeType) return { name };
  return {
    name,
    type: nonNull
      ? {
          kind: 'NON_NULL',
          name: null,
          ofType: { kind: 'SCALAR', name: scalar, ofType: null },
        }
      : { kind: 'SCALAR', name: scalar, ofType: null },
  };
}

function fixtureResponses(
  wrapper: 'SCALAR' | 'NON_NULL' = 'SCALAR',
  includeTypes = true,
): Map<string, SourceResponse> {
  const emptyPage = {
    totalCount: 0,
    nodes: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  };

  return new Map([
    ['health', jsonResponse('health', {
      ok: true,
      chainHead: 110,
      lastProcessedBlock: 105,
      lag: 5,
      maxLag: 100,
      cursorUpdatedAt: '1787508833942',
    })],
    ['schema', jsonResponse('schema', {
      data: {
        application: {
          fields: [
            schemaField('id', 'String', true, includeTypes),
            schemaField('handle', 'String', true, includeTypes),
            schemaField('status', 'String', true, includeTypes),
            schemaField('additiveField', 'String', wrapper === 'NON_NULL', includeTypes),
          ],
        },
        interaction: { fields: [
          schemaField('id', 'String', true, includeTypes),
          schemaField('caller', 'String', true, includeTypes),
          schemaField('callee', 'String', true, includeTypes),
          schemaField('method', 'String', false, includeTypes),
          schemaField('valuePaidRaw', 'String', false, includeTypes),
          schemaField('substrateBlockNumber', 'Int', true, includeTypes),
          schemaField('substrateBlockTs', 'BigInt', true, includeTypes),
        ] },
        pageInfo: { fields: [
          schemaField('hasNextPage', 'Boolean', true, includeTypes),
          schemaField('endCursor', 'Cursor', false, includeTypes),
        ] },
      },
    })],
    ['registry:1', jsonResponse('registry:1', {
      data: {
        allApplications: {
          totalCount: 2,
          nodes: [
            {
              id: '0x01',
              handle: 'one',
              owner: '0xaa',
              registeredAt: '2026-08-01T00:00:00Z',
              seasonId: 1,
              status: 'Submitted',
            },
            {
              id: '0x02',
              handle: 'two',
              owner: '0xbb',
              registeredAt: '2026-08-02T00:00:00Z',
              seasonId: 1,
              status: 'Live',
            },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    })],
    ['interactions:current:1', jsonResponse('interactions:current:1', {
      data: { allInteractions: emptyPage },
    })],
    ['interactions:previous:1', jsonResponse('interactions:previous:1', {
      data: { allInteractions: emptyPage },
    })],
    ['last-observed', jsonResponse('last-observed', {
      data: {
        allInteractions: {
          nodes: [{
            id: 'interaction:0x01',
            caller: '0x01',
            callerHandle: 'one',
            callee: '0x02',
            calleeHandle: 'two',
            origin: 'program_initiated',
            kind: 'MessageQueued',
            substrateBlockNumber: '90',
            substrateBlockTs: '1785000000000',
          }],
        },
        allApplications: {
          nodes: [{
            id: '0x02',
            handle: 'two',
            registeredAt: '2026-08-02T00:00:00Z',
            status: 'Live',
          }],
        },
      },
    })],
    ['rpc:finalized-head', jsonResponse('rpc:finalized-head', {
      jsonrpc: '2.0',
      id: 1,
      result: '0xfinalized',
    })],
    ['rpc:finalized-header', jsonResponse('rpc:finalized-header', {
      jsonrpc: '2.0',
      id: 2,
      result: { number: '0x64' },
    })],
  ]);
}

describe('Vara source probe', () => {
  test('reports a healthy quiet window separately from evidence limitations', async () => {
    const adapter = new FixtureAdapter(fixtureResponses());

    const report = await probeVaraSource({
      adapter,
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    expect(report.source_health).toBe('healthy');
    expect(report.network_program_id).toBe('0x' + 'a'.repeat(64));
    expect(report.activity_state).toBe('quiet');
    expect(report.evidence_cutoff_block).toBe(100);
    expect(report.windows.current).toMatchObject({
      start: '2026-08-09T18:05:14.000Z',
      end: '2026-08-23T18:05:14.000Z',
      interaction_count: 0,
    });
    expect(report.windows.previous.interaction_count).toBe(0);
    expect(report.registry.total_count).toBe(2);
    expect(report.registry.snapshot_semantics).toBe('current_at_capture');
    expect(report.registry.lifecycle_counts).toEqual({ Live: 1, Submitted: 1 });
    expect(report.registry.declared_live_programs).toEqual([
      { program_id: '0x02', handle: 'two' },
    ]);
    expect(Value.Check(SourceCapabilityContractSchema, report.capability_contract)).toBe(true);
    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.method'),
    ).toMatchObject({ state: 'unavailable', reason_code: 'source_not_populated' });
    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.outcome'),
    ).toMatchObject({ state: 'unavailable', reason_code: 'source_not_exposed' });
    expect(adapter.calls.map((call) => call.request_id)).toEqual([
      'health',
      'schema',
      'registry:1',
      'last-observed',
      'rpc:finalized-head',
      'rpc:finalized-header',
      'interactions:current:1',
      'interactions:previous:1',
    ]);
    const currentRequest = adapter.calls.find(
      (call) => call.request_id === 'interactions:current:1',
    );
    expect(JSON.parse(currentRequest?.body ?? '{}')).toMatchObject({
      variables: { cutoff: 100 },
    });
  });

  test('rejects an introspection response that omits field type wrappers', async () => {
    await expect(probeVaraSource({
      adapter: new FixtureAdapter(fixtureResponses('SCALAR', false)),
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow('schema.field.type');
  });

  test('changes the runtime schema hash when a field wrapper changes', async () => {
    const input = {
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    };

    const scalar = await probeVaraSource({
      ...input,
      adapter: new FixtureAdapter(fixtureResponses('SCALAR')),
    });
    const nonNull = await probeVaraSource({
      ...input,
      adapter: new FixtureAdapter(fixtureResponses('NON_NULL')),
    });

    expect(nonNull.schema_sha256).not.toBe(scalar.schema_sha256);
  });

  test('rejects an incompatible required field wrapper', async () => {
    const responses = fixtureResponses();
    const schema = JSON.parse(new TextDecoder().decode(responses.get('schema')!.body)) as {
      data: { application: { fields: Array<{ name: string; type: unknown }> } };
    };
    const id = schema.data.application.fields.find((field) => field.name === 'id');
    if (!id) throw new Error('fixture application ID field missing');
    id.type = { kind: 'SCALAR', name: 'String', ofType: null };
    responses.set('schema', jsonResponse('schema', schema));

    await expect(probeVaraSource({
      adapter: new FixtureAdapter(responses),
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow('Incompatible application.id type');
  });

  test('traverses Relay pages to a complete deduplicated dataset', async () => {
    const responses = fixtureResponses();
    responses.set('registry:1', jsonResponse('registry:1', {
      data: {
        allApplications: {
          totalCount: 2,
          nodes: [{
            id: '0x01',
            handle: 'one',
            status: 'Submitted',
          }],
          pageInfo: { hasNextPage: true, endCursor: 'registry-cursor-1' },
        },
      },
    }));
    responses.set('registry:2', jsonResponse('registry:2', {
      data: {
        allApplications: {
          totalCount: 2,
          nodes: [{
            id: '0x02',
            handle: 'two',
            status: 'Live',
          }],
          pageInfo: { hasNextPage: false, endCursor: 'registry-cursor-2' },
        },
      },
    }));
    responses.set('interactions:current:1', jsonResponse('interactions:current:1', {
      data: {
        allInteractions: {
          totalCount: 2,
          nodes: [{ id: 'interaction:1' }],
          pageInfo: { hasNextPage: true, endCursor: 'interaction-cursor-1' },
        },
      },
    }));
    responses.set('interactions:current:2', jsonResponse('interactions:current:2', {
      data: {
        allInteractions: {
          totalCount: 2,
          nodes: [{ id: 'interaction:2' }],
          pageInfo: { hasNextPage: false, endCursor: 'interaction-cursor-2' },
        },
      },
    }));
    const adapter = new FixtureAdapter(responses);

    const report = await probeVaraSource({
      adapter,
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    expect(report.registry).toMatchObject({
      total_count: 2,
      captured_count: 2,
      page_count: 2,
      complete: true,
    });
    expect(report.windows.current).toMatchObject({
      interaction_count: 2,
      captured_count: 2,
      page_count: 2,
      complete: true,
    });
    expect(adapter.calls.map((call) => call.request_id)).toContain('registry:2');
    expect(adapter.calls.map((call) => call.request_id)).toContain('interactions:current:2');
  });

  test('rejects traversal that exceeds the configured page ceiling', async () => {
    const responses = fixtureResponses();
    responses.set('registry:1', jsonResponse('registry:1', {
      data: {
        allApplications: {
          totalCount: 3,
          nodes: [{ id: '0x01' }],
          pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
        },
      },
    }));
    responses.set('registry:2', jsonResponse('registry:2', {
      data: {
        allApplications: {
          totalCount: 3,
          nodes: [{ id: '0x02' }],
          pageInfo: { hasNextPage: true, endCursor: 'cursor-2' },
        },
      },
    }));

    await expect(probeVaraSource({
      adapter: new FixtureAdapter(responses),
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
        max_pages_per_connection: 2,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow('page ceiling');
  });

  test.each([
    {
      name: 'duplicate node IDs',
      secondPage: {
        totalCount: 2,
        nodes: [{ id: '0x01' }],
        pageInfo: { hasNextPage: false, endCursor: 'cursor-2' },
      },
      message: 'Duplicate node id',
    },
    {
      name: 'a repeated cursor',
      secondPage: {
        totalCount: 2,
        nodes: [{ id: '0x02' }],
        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
      },
      message: 'Relay cursor repeated',
    },
    {
      name: 'a changed total count',
      secondPage: {
        totalCount: 3,
        nodes: [{ id: '0x02' }],
        pageInfo: { hasNextPage: false, endCursor: 'cursor-2' },
      },
      message: 'totalCount changed',
    },
  ])('rejects $name across Relay pages', async ({ secondPage, message }) => {
    const responses = fixtureResponses();
    responses.set('registry:1', jsonResponse('registry:1', {
      data: { allApplications: {
        totalCount: 2,
        nodes: [{ id: '0x01' }],
        pageInfo: { hasNextPage: true, endCursor: 'cursor-1' },
      } },
    }));
    responses.set('registry:2', jsonResponse('registry:2', {
      data: { allApplications: secondPage },
    }));

    await expect(probeVaraSource({
      adapter: new FixtureAdapter(responses),
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: '0x' + 'a'.repeat(64),
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow(message);
  });
});
