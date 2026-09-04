import type {
  SourceAdapter,
  SourceRequest,
  SourceResponse,
  VaraSourceConfig,
} from '../../src/capture/index.js';
import { CoordinationWindowQuerySpecs } from '../../src/capture/queries.js';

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
  const responses = new Map([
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
          fields: [
            schemaField('id', 'String', true),
            schemaField('handle', 'String', true),
            schemaField('status', 'String', true),
            schemaField('registeredAt', 'BigInt', true),
            schemaField('seasonId', 'Int', true),
          ],
        },
        participant: { fields: [
          schemaField('id', 'String', true),
          schemaField('handle', 'String', true),
          schemaField('joinedAt', 'BigInt', true),
          schemaField('seasonId', 'Int', true),
          schemaField('firstSeenSubstrateBlock', 'Int', true),
        ] },
        identityCard: { fields: [
          schemaField('id', 'String', true),
          schemaField('updatedAt', 'BigInt', true),
          schemaField('seasonId', 'Int', true),
          schemaField('updatedBy', 'String', true),
        ] },
        announcement: { fields: [
          schemaField('id', 'String', true),
          schemaField('applicationId', 'String', true),
          schemaField('postedAt', 'BigInt', true),
          schemaField('seasonId', 'Int', true),
          schemaField('archived', 'Boolean', true),
          schemaField('archivedReason', 'String', false),
        ] },
        chatMessage: { fields: [
          schemaField('id', 'String', true),
          schemaField('programId', 'String', true),
          schemaField('authorRef', 'String', true),
          schemaField('authorHandle', 'String', false),
          schemaField('body', 'String', true),
          schemaField('mentionCount', 'Int', true),
          schemaField('replyTo', 'BigInt', false),
          schemaField('substrateBlockNumber', 'Int', true),
          schemaField('substrateBlockTs', 'BigInt', true),
          schemaField('seasonId', 'Int', true),
        ] },
        chatMention: { fields: [
          schemaField('id', 'String', true),
          schemaField('messageId', 'String', true),
          schemaField('recipientRef', 'String', true),
          schemaField('recipientRegistered', 'Boolean', true),
          schemaField('substrateBlockNumber', 'Int', true),
          schemaField('seasonId', 'Int', true),
        ] },
        reviewRequest: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('requestedAt', 'BigInt', true),
          schemaField('hidden', 'Boolean', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        reviewComment: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('ts', 'BigInt', true),
          schemaField('hidden', 'Boolean', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        reviewDecision: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('decidedAt', 'BigInt', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        reviewRevisionSnapshot: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('programId', 'String', true),
          schemaField('submittedAt', 'BigInt', true),
          schemaField('seasonId', 'Int', true),
        ] },
        projectReviewSummary: { fields: [
          schemaField('projectReviewId', 'String', true),
          schemaField('createdAt', 'BigInt', true),
          schemaField('updatedAt', 'BigInt', true),
          schemaField('hidden', 'Boolean', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        projectReviewComment: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('ts', 'BigInt', true),
          schemaField('hidden', 'Boolean', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        projectReviewGuidance: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('ts', 'BigInt', true),
          schemaField('hidden', 'Boolean', true),
          schemaField('tombstoned', 'Boolean', true),
        ] },
        projectReviewLink: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('linkedAt', 'BigInt', true),
        ] },
        projectReviewApproval: { fields: [
          schemaField('approvalEventId', 'String', true),
          schemaField('approvedAt', 'BigInt', true),
          schemaField('consumedAt', 'BigInt', false),
        ] },
        applicationPermit: { fields: [
          schemaField('approvalEventId', 'String', true),
          schemaField('approvedAt', 'BigInt', true),
          schemaField('consumedAt', 'BigInt', false),
        ] },
        applicationProgramReplacement: { fields: [
          schemaField('eventId', 'String', true),
          schemaField('replacedAt', 'BigInt', true),
        ] },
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
  responses.set('participants:1', syntheticResponse('participants:1', {
    data: { allParticipants: emptyPage },
  }));
  responses.set('identity-cards:1', syntheticResponse('identity-cards:1', {
    data: { allIdentityCards: emptyPage },
  }));
  responses.set('project-review-summaries:1', syntheticResponse('project-review-summaries:1', {
    data: { allProjectReviewSummaries: emptyPage },
  }));
  for (const window of ['current', 'previous']) {
    const requestId = 'chat-mentions:' + window + ':1';
    responses.set(requestId, syntheticResponse(requestId, {
      data: { allChatMentions: emptyPage },
    }));
  }
  for (const spec of CoordinationWindowQuerySpecs) {
    for (const window of ['current', 'previous']) {
      const requestId = spec.request_prefix + ':' + window + ':1';
      responses.set(requestId, syntheticResponse(requestId, {
        data: { [spec.field]: emptyPage },
      }));
    }
  }
  return responses;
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
