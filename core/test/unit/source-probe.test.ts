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

function schemaField(name: string, wrapper: 'SCALAR' | 'NON_NULL', includeType = true): unknown {
  if (!includeType) return { name };
  return {
    name,
    type: wrapper === 'NON_NULL'
      ? {
          kind: 'NON_NULL',
          name: null,
          ofType: { kind: 'SCALAR', name: 'String', ofType: null },
        }
      : { kind: 'SCALAR', name: 'String', ofType: null },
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
          fields: ['id', 'handle', 'status']
            .map((name) => schemaField(name, wrapper, includeTypes)),
        },
        interaction: { fields: [
          'id',
          'caller',
          'callee',
          'method',
          'valuePaidRaw',
          'substrateBlockNumber',
          'substrateBlockTs',
        ].map((name) => schemaField(name, wrapper, includeTypes)) },
        pageInfo: { fields: [
          'hasNextPage',
          'endCursor',
        ].map((name) => schemaField(name, wrapper, includeTypes)) },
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
    expect(report.windows.current).toEqual({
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
      'interactions:current:1',
      'interactions:previous:1',
      'last-observed',
      'rpc:finalized-head',
      'rpc:finalized-header',
    ]);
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
});
