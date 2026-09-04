import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { SourceCapabilityContractSchema } from '../../src/contracts/index.js';
import {
  probeVaraSource,
  type SourceAdapter,
  type SourceRequest,
  type SourceResponse,
} from '../../src/capture/index.js';
import { CoordinationWindowQuerySpecs } from '../../src/capture/queries.js';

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

function coordinationSchema(includeTypes: boolean): Record<string, unknown> {
  const fields: Record<string, ReadonlyArray<readonly [string, string, boolean]>> = {
    participant: [
      ['id', 'String', true], ['handle', 'String', true], ['joinedAt', 'BigInt', true],
      ['seasonId', 'Int', true], ['firstSeenSubstrateBlock', 'Int', true],
    ],
    identityCard: [
      ['id', 'String', true], ['updatedAt', 'BigInt', true], ['seasonId', 'Int', true],
      ['updatedBy', 'String', true],
    ],
    announcement: [
      ['id', 'String', true], ['applicationId', 'String', true], ['postedAt', 'BigInt', true],
      ['seasonId', 'Int', true], ['archived', 'Boolean', true], ['archivedReason', 'String', false],
    ],
    chatMessage: [
      ['id', 'String', true], ['programId', 'String', true],
      ['authorRef', 'String', true], ['authorHandle', 'String', false],
      ['body', 'String', true], ['mentionCount', 'Int', true], ['replyTo', 'BigInt', false],
      ['substrateBlockNumber', 'Int', true], ['substrateBlockTs', 'BigInt', true],
      ['seasonId', 'Int', true],
    ],
    chatMention: [
      ['id', 'String', true], ['messageId', 'String', true], ['recipientRef', 'String', true],
      ['recipientRegistered', 'Boolean', true], ['substrateBlockNumber', 'Int', true],
      ['seasonId', 'Int', true],
    ],
    reviewRequest: [
      ['eventId', 'String', true], ['requestedAt', 'BigInt', true],
      ['hidden', 'Boolean', true], ['tombstoned', 'Boolean', true],
    ],
    reviewComment: [
      ['eventId', 'String', true], ['ts', 'BigInt', true],
      ['hidden', 'Boolean', true], ['tombstoned', 'Boolean', true],
    ],
    reviewDecision: [
      ['eventId', 'String', true], ['decidedAt', 'BigInt', true], ['tombstoned', 'Boolean', true],
    ],
    reviewRevisionSnapshot: [
      ['eventId', 'String', true], ['programId', 'String', true],
      ['submittedAt', 'BigInt', true], ['seasonId', 'Int', true],
    ],
    projectReviewSummary: [
      ['projectReviewId', 'String', true], ['createdAt', 'BigInt', true],
      ['updatedAt', 'BigInt', true], ['hidden', 'Boolean', true], ['tombstoned', 'Boolean', true],
    ],
    projectReviewComment: [
      ['eventId', 'String', true], ['ts', 'BigInt', true],
      ['hidden', 'Boolean', true], ['tombstoned', 'Boolean', true],
    ],
    projectReviewGuidance: [
      ['eventId', 'String', true], ['ts', 'BigInt', true],
      ['hidden', 'Boolean', true], ['tombstoned', 'Boolean', true],
    ],
    projectReviewLink: [['eventId', 'String', true], ['linkedAt', 'BigInt', true]],
    projectReviewApproval: [
      ['approvalEventId', 'String', true], ['approvedAt', 'BigInt', true],
      ['consumedAt', 'BigInt', false],
    ],
    applicationPermit: [
      ['approvalEventId', 'String', true], ['approvedAt', 'BigInt', true],
      ['consumedAt', 'BigInt', false],
    ],
    applicationProgramReplacement: [
      ['eventId', 'String', true], ['replacedAt', 'BigInt', true],
    ],
  };
  return Object.fromEntries(Object.entries(fields).map(([type, definitions]) => [
    type,
    { fields: definitions.map(([name, scalar, nonNull]) => (
      schemaField(name, scalar, nonNull, includeTypes)
    )) },
  ]));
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

  const responses = new Map([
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
            schemaField('registeredAt', 'BigInt', true, includeTypes),
            schemaField('seasonId', 'Int', true, includeTypes),
            schemaField('additiveField', 'String', wrapper === 'NON_NULL', includeTypes),
          ],
        },
        ...coordinationSchema(includeTypes),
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
  responses.set('participants:1', jsonResponse('participants:1', {
    data: { allParticipants: emptyPage },
  }));
  responses.set('identity-cards:1', jsonResponse('identity-cards:1', {
    data: { allIdentityCards: emptyPage },
  }));
  responses.set('project-review-summaries:1', jsonResponse('project-review-summaries:1', {
    data: { allProjectReviewSummaries: emptyPage },
  }));
  for (const window of ['current', 'previous']) {
    const requestId = 'chat-mentions:' + window + ':1';
    responses.set(requestId, jsonResponse(requestId, {
      data: { allChatMentions: emptyPage },
    }));
  }
  for (const spec of CoordinationWindowQuerySpecs) {
    for (const window of ['current', 'previous']) {
      const requestId = spec.request_prefix + ':' + window + ':1';
      responses.set(requestId, jsonResponse(requestId, {
        data: { [spec.field]: emptyPage },
      }));
    }
  }
  return responses;
}

describe('Vara source probe', () => {
  test('captures the dated Cerberus coordination fixture without promoting queue edges', async () => {
    const fixtureBytes = await readFile(new URL(
      '../fixtures/source/cerberus-2026-08-28.json',
      import.meta.url,
    ));
    expect(createHash('sha256').update(fixtureBytes).digest('hex'))
      .toBe('ced862083c3a226dc73d46f65201b10a4a3966bee00c116e0f0728fdaaa509df');
    const fixture = JSON.parse(fixtureBytes.toString()) as {
      canonical_program_id: string;
      participant: Record<string, unknown>;
      project_review_summary: Record<string, unknown>;
      typed_actions: Array<{ source_type: string; record: Record<string, unknown> }>;
      chat_mentions: Array<Record<string, unknown>>;
      evidence_only_queue_edges: Array<Record<string, unknown>>;
      deduplication: { stable_cross_record_link_available: boolean };
    };
    const chat = fixture.typed_actions.find((item) => item.source_type === 'ChatMessage');
    const projectComment = fixture.typed_actions.find(
      (item) => item.source_type === 'ProjectReviewComment',
    );
    if (!chat || !projectComment) throw new Error('Dated source fixture was incomplete');

    const page = (nodes: unknown[]) => ({
      totalCount: nodes.length,
      nodes,
      pageInfo: { hasNextPage: false, endCursor: null },
    });
    const responses = fixtureResponses();
    responses.set('health', jsonResponse('health', {
      ok: true,
      chainHead: 35_942_608,
      lastProcessedBlock: 35_942_608,
      lag: 0,
      maxLag: 100,
      cursorUpdatedAt: '1788489290278',
    }));
    responses.set('rpc:finalized-header', jsonResponse('rpc:finalized-header', {
      jsonrpc: '2.0', id: 2, result: { number: '0x' + (35_942_608).toString(16) },
    }));
    responses.set('participants:1', jsonResponse('participants:1', {
      data: { allParticipants: page([fixture.participant]) },
    }));
    responses.set('project-review-summaries:1', jsonResponse('project-review-summaries:1', {
      data: { allProjectReviewSummaries: page([fixture.project_review_summary]) },
    }));
    responses.set('chat-messages:current:1', jsonResponse('chat-messages:current:1', {
      data: { allChatMessages: page([chat.record]) },
    }));
    responses.set(
      'project-review-comments:current:1',
      jsonResponse('project-review-comments:current:1', {
        data: { allProjectReviewComments: page([projectComment.record]) },
      }),
    );
    responses.set('interactions:current:1', jsonResponse('interactions:current:1', {
      data: { allInteractions: page(fixture.evidence_only_queue_edges) },
    }));
    responses.set('chat-mentions:current:1', jsonResponse('chat-mentions:current:1', {
      data: { allChatMentions: page(fixture.chat_mentions) },
    }));

    const report = await probeVaraSource({
      adapter: new FixtureAdapter(responses),
      config: {
        graphql_url: 'https://graphql.fixture.invalid',
        health_url: 'https://health.fixture.invalid',
        rpc_url: 'https://rpc.fixture.invalid',
        network_program_id: fixture.canonical_program_id,
        season_id: 1,
        timeout_ms: 1_000,
        max_response_bytes: 1_000_000,
      },
      now: () => new Date('2026-09-04T02:34:50.278Z'),
    });

    const connection = (source: string) => report.coordination.connections.find(
      (item) => item.source === source && item.window === 'current',
    );
    expect(connection('chat_messages')).toMatchObject({
      cutoff_bounded: true,
      captured_count: 1,
      eligible_count: 1,
      complete: true,
    });
    expect(connection('project_review_comments')).toMatchObject({
      cutoff_mode: 'event_locator',
      captured_count: 1,
      eligible_count: 1,
    });
    expect(connection('interactions')).toMatchObject({ captured_count: 2, eligible_count: 2 });
    expect(connection('chat_mentions')).toMatchObject({ captured_count: 1, eligible_count: 1 });
    expect(report.coordination.connections.find((item) => (
      item.source === 'project_review_summaries' && item.window === 'snapshot'
    ))).toMatchObject({ captured_count: 1, eligible_count: null });
    expect(report.activity_state).toBe('active');
    expect(fixture.deduplication.stable_cross_record_link_available).toBe(false);
  });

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
    expect(new Set(report.coordination.connections.map((connection) => connection.source))).toEqual(
      new Set([
        'applications',
        'participants',
        'identity_cards',
        'project_review_summaries',
        'interactions',
        'announcements',
        'chat_messages',
        'chat_mentions',
        'review_requests',
        'review_comments',
        'review_decisions',
        'review_revision_submissions',
        'project_review_comments',
        'project_review_guidance',
        'project_review_links',
        'project_review_approvals',
        'application_permits',
        'application_program_replacements',
      ]),
    );
    expect(Value.Check(SourceCapabilityContractSchema, report.capability_contract)).toBe(true);
    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.method'),
    ).toMatchObject({ state: 'unavailable', reason_code: 'source_not_populated' });
    expect(
      report.capability_contract.capabilities.find((item) => item.key === 'interaction.outcome'),
    ).toMatchObject({ state: 'unavailable', reason_code: 'source_not_exposed' });
    const requestIds = adapter.calls.map((call) => call.request_id);
    expect(requestIds).toEqual(expect.arrayContaining([
      'health',
      'rpc:finalized-head',
      'schema',
      'registry:1',
      'last-observed',
      'rpc:finalized-header',
      'participants:1',
      'identity-cards:1',
      'project-review-summaries:1',
      'interactions:current:1',
      'interactions:previous:1',
      'chat-mentions:current:1',
      'chat-mentions:previous:1',
    ]));
    for (const spec of CoordinationWindowQuerySpecs) {
      expect(requestIds).toContain(spec.request_prefix + ':current:1');
      expect(requestIds).toContain(spec.request_prefix + ':previous:1');
    }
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

  test('rejects a Chat message whose complete mention connection disagrees with its count', async () => {
    const responses = fixtureResponses();
    responses.set('chat-messages:current:1', jsonResponse('chat-messages:current:1', {
      data: {
        allChatMessages: {
          totalCount: 1,
          nodes: [{
            id: '0x' + 'a'.repeat(64) + ':90:1:1',
            programId: '0x' + 'a'.repeat(64),
            mentionCount: 1,
            substrateBlockNumber: 90,
          }],
          pageInfo: { hasNextPage: false, endCursor: null },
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
      },
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow('Chat mentionCount disagreed with the mention connection');
  });

  test('rejects a Chat record attributed to a different coordination program', async () => {
    const responses = fixtureResponses();
    responses.set('chat-messages:current:1', jsonResponse('chat-messages:current:1', {
      data: { allChatMessages: {
        totalCount: 1,
        nodes: [{
          id: '0x' + 'b'.repeat(64) + ':90:1:1',
          programId: '0x' + 'b'.repeat(64),
          mentionCount: 0,
          substrateBlockNumber: 90,
        }],
        pageInfo: { hasNextPage: false, endCursor: null },
      } },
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
    })).rejects.toThrow('Chat message program did not match the canonical program');
  });

  test('rejects a Chat event locator from a different coordination program', async () => {
    const responses = fixtureResponses();
    responses.set('chat-messages:current:1', jsonResponse('chat-messages:current:1', {
      data: { allChatMessages: {
        totalCount: 1,
        nodes: [{
          id: '0x' + 'b'.repeat(64) + ':90:1:1',
          programId: '0x' + 'a'.repeat(64),
          mentionCount: 0,
          substrateBlockNumber: 90,
        }],
        pageInfo: { hasNextPage: false, endCursor: null },
      } },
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
    })).rejects.toThrow('Chat message locator did not match the canonical program');
  });

  test('accepts noncanonical project-review approval locators and still applies the cutoff', async () => {
    const responses = fixtureResponses();
    responses.set(
      'project-review-approvals:current:1',
      jsonResponse('project-review-approvals:current:1', {
        data: { allProjectReviewApprovals: {
          totalCount: 2,
          nodes: [
            { id: '0x' + 'b'.repeat(64) + ':90:1:1', approvedAt: '1787000000000' },
            { id: '0x' + 'b'.repeat(64) + ':101:1:1', approvedAt: '1787000000001' },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        } },
      }),
    );

    const report = await probeVaraSource({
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
    });

    expect(report.coordination.connections.find((connection) => (
      connection.source === 'project_review_approvals' && connection.window === 'current'
    ))).toMatchObject({ captured_count: 2, eligible_count: 1 });
  });

  test('rejects an above-cutoff row returned by a direct-block query', async () => {
    const responses = fixtureResponses();
    responses.set('interactions:current:1', jsonResponse('interactions:current:1', {
      data: { allInteractions: {
        totalCount: 1,
        nodes: [{ id: 'interaction:future-block', substrateBlockNumber: 101 }],
        pageInfo: { hasNextPage: false, endCursor: null },
      } },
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
    })).rejects.toThrow('Block-filtered connection exceeded the evidence cutoff');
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
          nodes: [{ id: 'interaction:1', substrateBlockNumber: 90 }],
          pageInfo: { hasNextPage: true, endCursor: 'interaction-cursor-1' },
        },
      },
    }));
    responses.set('interactions:current:2', jsonResponse('interactions:current:2', {
      data: {
        allInteractions: {
          totalCount: 2,
          nodes: [{ id: 'interaction:2', substrateBlockNumber: 91 }],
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
