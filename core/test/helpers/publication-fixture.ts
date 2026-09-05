import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sha256Bytes } from '../../src/capture/files.js';
import {
  buildAndPromotePublication,
  type MethodRelease,
} from '../../src/publications/index.js';
import {
  createDerivationCapture,
  programA,
  programB,
  type FixtureInteraction,
} from './derivation-fixture.js';
import { syntheticResponse } from './vara-source-fixture.js';
import { editionApprovalContentSha256, parseEditionMarkdown } from '../../src/editorial/parse.js';

const methodSource = Buffer.from('api fixture method source');

function methodRelease(character: string): MethodRelease {
  return {
    schema_version: 1,
    method_release_version: 'method-release-v1',
    source_commit: character.repeat(40),
    source_tree: character.repeat(40),
    lockfiles: [{ path: 'pnpm-lock.yaml', sha256: character.repeat(64) }],
    runtime: { node: 'v22.23.1', platform: 'linux', architecture: 'x64' },
    build_sha256: sha256Bytes(methodSource),
    source_release: {
      kind: 'embedded',
      path: 'method-source.json',
      sha256: sha256Bytes(methodSource),
    },
  };
}

export interface PublicationFixture {
  root: string;
  publication_root: string;
  status_path: string;
  public_key: ReturnType<typeof generateKeyPairSync>['publicKey'];
  first_publication_id: string;
  second_publication_id: string;
  edition_slug: string;
  cerberus_participant_id: string;
  canonical_program_id: string;
  interaction_id: string;
  evidence_block_number: number;
  cleanup: () => Promise<void>;
}

function sourcePage(nodes: unknown[]) {
  return {
    totalCount: nodes.length,
    nodes,
    pageInfo: { hasNextPage: false, endCursor: null },
  };
}

export async function createPublicationFixture(): Promise<PublicationFixture> {
  const root = await mkdtemp(join(tmpdir(), 'aan-api-fixture-'));
  const stateRoot = join(root, 'state');
  const fixtureSource = JSON.parse(await readFile(new URL(
    '../fixtures/source/cerberus-2026-08-28.json',
    import.meta.url,
  ), 'utf8')) as {
    canonical_program_id: string;
    participant: { id: string } & Record<string, unknown>;
    project_review_summary: Record<string, unknown>;
    typed_actions: Array<{ source_type: string; record: Record<string, unknown> }>;
    chat_mentions: Array<Record<string, unknown>>;
    evidence_only_queue_edges: FixtureInteraction[];
  };
  const chat = fixtureSource.typed_actions.find((item) => item.source_type === 'ChatMessage');
  const comment = fixtureSource.typed_actions.find(
    (item) => item.source_type === 'ProjectReviewComment',
  );
  if (!chat || !comment || !fixtureSource.evidence_only_queue_edges[1]) {
    throw new Error('Cerberus API fixture data was incomplete');
  }
  const capture = await createDerivationCapture({
    state_root: stateRoot,
    observed_at: '2026-09-04T02:34:50.278Z',
    network_program_id: fixtureSource.canonical_program_id,
    current: [
      ...fixtureSource.evidence_only_queue_edges,
      {
        id: 'interaction:current-one',
        caller: programA,
        callerHandle: 'alpha',
        callerKind: 'Program',
        callee: programB,
        calleeHandle: 'beta',
        origin: 'program_initiated',
        substrateBlockNumber: 35_900_000,
        substrateBlockTs: String(Date.parse('2026-09-01T18:05:15.000Z')),
      },
    ],
    previous: [{
      id: 'interaction:previous-one',
      caller: programB,
      callerHandle: 'beta',
      callerKind: 'Program',
      callee: programA,
      calleeHandle: 'alpha',
      origin: 'program_initiated',
      substrateBlockNumber: 35_000_000,
      substrateBlockTs: String(Date.parse('2026-08-15T18:05:15.000Z')),
    }],
    configure_responses: (responses) => {
      const health = {
        ok: true,
        chainHead: 35_942_608,
        lastProcessedBlock: 35_942_608,
        lag: 0,
        maxLag: 100,
        cursorUpdatedAt: '1788489290278',
      };
      responses.set('health', syntheticResponse('health', health));
      responses.set('health-after', syntheticResponse('health-after', health));
      responses.set('rpc:finalized-header', syntheticResponse('rpc:finalized-header', {
        jsonrpc: '2.0', id: 2, result: { number: '0x' + (35_942_608).toString(16) },
      }));
      responses.set('participants:1', syntheticResponse('participants:1', {
        data: { allParticipants: sourcePage([fixtureSource.participant]) },
      }));
      responses.set('project-review-summaries:1', syntheticResponse(
        'project-review-summaries:1',
        { data: { allProjectReviewSummaries: sourcePage([fixtureSource.project_review_summary]) } },
      ));
      responses.set('chat-messages:current:1', syntheticResponse('chat-messages:current:1', {
        data: { allChatMessages: sourcePage([chat.record]) },
      }));
      responses.set('chat-mentions:current:1', syntheticResponse('chat-mentions:current:1', {
        data: { allChatMentions: sourcePage(fixtureSource.chat_mentions) },
      }));
      responses.set(
        'project-review-comments:current:1',
        syntheticResponse('project-review-comments:current:1', {
          data: { allProjectReviewComments: sourcePage([comment.record]) },
        }),
      );
    },
  });
  const keys = generateKeyPairSync('ed25519');
  const publicationRoot = join(root, 'publications');
  const common = {
    database_path: capture.database_path,
    attempt_id: capture.attempt_id,
    publication_root: publicationRoot,
    method_config: {
      schema_version: 1 as const,
      method_version: 'aan-tv-method-v1' as const,
      cutoff_at: '2026-09-04T02:34:50.278Z',
      trailing_window_days: 14 as const,
      identity_version: 'identity-v1' as const,
      normalization_version: 'normalization-v1' as const,
      trace_version: 'trace-v1' as const,
      observation_version: 'observation-v1' as const,
      explanation_version: 'explanation-v1' as const,
    },
    method_source: methodSource,
    editorial_inputs: [],
    publisher_id: 'aan-tv',
    key_id: 'api-fixture-key',
    private_key: keys.privateKey,
    public_key: keys.publicKey,
  };
  const first = await buildAndPromotePublication({
    ...common,
    method_release: methodRelease('1'),
    now: () => new Date('2026-08-27T08:00:00.000Z'),
  });
  const traces = JSON.parse(
    await readFile(join(first.publication_path, 'traces.json'), 'utf8'),
  ) as { traces: Array<{ trace_id: string }> };
  const trace = traces.traces.find((item) => item.trace_id.startsWith('trace_'))!;
  const body = '# Edition 0\n\nOne observed trace appears in the captured window. [[evidence:trace]]\n';
  const editionContent = {
    schema_version: 1 as const,
    slug: 'edition-0',
    title: 'Edition 0',
    summary: 'A human-approved baseline bound to one verified Publication.',
    evidence_publication_id: first.publication_id,
    authors: ['editor-01'],
    evidence_refs: [{
      label: 'trace',
      kind: 'trace' as const,
      id: trace.trace_id,
      publication_id: first.publication_id,
    }],
    summary_refs: ['trace'],
    body_markdown: body,
  };
  const edition = parseEditionMarkdown([
    '---',
    ...Object.entries({
      ...editionContent,
      body_markdown: undefined,
      approval: {
        approved_by: 'publisher-01',
        approved_at: '2026-08-27T08:30:00.000Z',
        content_sha256: editionApprovalContentSha256(editionContent),
      },
    }).filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
    '---',
    body,
  ].join('\n'), 'editorial/editions/edition-0.md');
  const second = await buildAndPromotePublication({
    ...common,
    editorial_inputs: [edition],
    predecessor_publication_id: first.publication_id,
    method_release: methodRelease('2'),
    now: () => new Date('2026-08-27T09:00:00.000Z'),
  });
  return {
    root,
    publication_root: publicationRoot,
    status_path: join(stateRoot, 'operations', 'status.json'),
    public_key: keys.publicKey,
    first_publication_id: first.publication_id,
    second_publication_id: second.publication_id,
    edition_slug: edition.slug,
    cerberus_participant_id: fixtureSource.participant.id,
    canonical_program_id: fixtureSource.canonical_program_id,
    interaction_id: fixtureSource.evidence_only_queue_edges[1].id,
    evidence_block_number: fixtureSource.evidence_only_queue_edges[1].substrateBlockNumber,
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
