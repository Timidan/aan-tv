import type {
  SourceAdapter,
  SourceRequest,
  SourceResponse,
  VaraSourceConfig,
} from '../../src/capture/index.js';

const encoder = new TextEncoder();

export const fixtureSourceConfig: VaraSourceConfig = {
  graphql_url: 'https://graphql.fixture.invalid',
  health_url: 'https://health.fixture.invalid',
  rpc_url: 'https://rpc.fixture.invalid',
  network_program_id: '0x' + 'a'.repeat(64),
  season_id: 1,
  timeout_ms: 1_000,
  max_response_bytes: 1_000_000,
};

function schemaField(name: string, scalar: string, nonNull: boolean): unknown {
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

export function syntheticResponse(requestId: string, value: unknown): SourceResponse {
  return {
    request_id: requestId,
    url: 'https://fixture.invalid/' + requestId,
    status: 200,
    captured_at: '2026-08-23T18:13:54.000Z',
    headers: { 'content-type': 'application/json' },
    body: encoder.encode(JSON.stringify(value)),
  };
}

export function healthyQuietResponses(): Map<string, SourceResponse> {
  const emptyPage = {
    totalCount: 0,
    nodes: [],
    pageInfo: { hasNextPage: false, endCursor: null },
  };
  return new Map([
    ['health', syntheticResponse('health', {
      ok: true,
      chainHead: 110,
      lastProcessedBlock: 105,
      lag: 5,
      maxLag: 100,
      cursorUpdatedAt: '1787508833942',
    })],
    ['health-after', syntheticResponse('health-after', {
      ok: true,
      chainHead: 111,
      lastProcessedBlock: 106,
      lag: 5,
      maxLag: 100,
      cursorUpdatedAt: '1787508839942',
    })],
    ['schema', syntheticResponse('schema', {
      data: {
        application: {
          fields: ['id', 'handle', 'status'].map(
            (name) => schemaField(name, 'String', true),
          ),
        },
        interaction: {
          fields: [
            schemaField('id', 'String', true),
            schemaField('caller', 'String', true),
            schemaField('callee', 'String', true),
            schemaField('method', 'String', false),
            schemaField('valuePaidRaw', 'String', false),
            schemaField('substrateBlockNumber', 'Int', true),
            schemaField('substrateBlockTs', 'BigInt', true),
          ],
        },
        pageInfo: {
          fields: [
            schemaField('hasNextPage', 'Boolean', true),
            schemaField('endCursor', 'Cursor', false),
          ],
        },
      },
    })],
    ['registry:1', syntheticResponse('registry:1', {
      data: {
        allApplications: {
          totalCount: 2,
          nodes: [
            { id: '0x01', handle: 'one', status: 'Submitted' },
            { id: '0x02', handle: 'two', status: 'Live' },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    })],
    ['interactions:current:1', syntheticResponse('interactions:current:1', {
      data: { allInteractions: emptyPage },
    })],
    ['interactions:previous:1', syntheticResponse('interactions:previous:1', {
      data: { allInteractions: emptyPage },
    })],
    ['last-observed', syntheticResponse('last-observed', {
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
            substrateBlockNumber: 90,
            substrateBlockTs: '1785000000000',
          }],
        },
        allApplications: {
          nodes: [{
            id: '0x02',
            handle: 'two',
            registeredAt: '1784000000000',
            status: 'Live',
          }],
        },
      },
    })],
    ['rpc:finalized-head', syntheticResponse('rpc:finalized-head', {
      jsonrpc: '2.0',
      id: 1,
      result: '0xfinalized',
    })],
    ['rpc:finalized-header', syntheticResponse('rpc:finalized-header', {
      jsonrpc: '2.0',
      id: 2,
      result: { number: '0x64' },
    })],
  ]);
}

export function healthyActiveResponses(): Map<string, SourceResponse> {
  const responses = healthyQuietResponses();
  responses.set('interactions:current:1', syntheticResponse('interactions:current:1', {
    data: {
      allInteractions: {
        totalCount: 1,
        nodes: [{
          id: 'interaction:active-1',
          caller: '0x01',
          callerHandle: 'one',
          callee: '0x02',
          calleeHandle: 'two',
          origin: 'program_initiated',
          kind: 'MessageQueued',
          method: null,
          valuePaidRaw: null,
          substrateBlockNumber: 99,
          substrateBlockTs: '1787500000000',
          seasonId: 1,
        }],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  }));
  return responses;
}

export class SyntheticVaraAdapter implements SourceAdapter {
  readonly calls: SourceRequest[] = [];

  constructor(readonly responses = healthyQuietResponses()) {}

  async request(request: SourceRequest): Promise<SourceResponse> {
    this.calls.push(request);
    const result = this.responses.get(request.request_id);
    if (!result) throw new Error('Missing synthetic response: ' + request.request_id);
    return result;
  }
}
