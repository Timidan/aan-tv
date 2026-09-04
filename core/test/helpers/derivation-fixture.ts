import { join } from 'node:path';

import { captureEvidence } from '../../src/capture/index.js';
import type { SourceResponse } from '../../src/capture/source.js';
import {
  SyntheticVaraAdapter,
  fixtureSourceConfig,
  healthyQuietResponses,
  syntheticResponse,
} from './vara-source-fixture.js';

export const actorId = (character: string): string => '0x' + character.repeat(64);
export const programA = actorId('b');
export const programB = actorId('c');
export const programC = actorId('d');
export const sharedOwner = actorId('e');
export const distinctOwner = actorId('f');
export const walletA = actorId('8');
export const walletB = actorId('9');

export interface FixtureInteraction {
  id: string;
  caller: string;
  callerHandle: string | null;
  callerKind: string;
  callee: string;
  calleeHandle: string | null;
  origin: string;
  kind?: string;
  method?: string | null;
  valuePaidRaw?: string | null;
  substrateBlockNumber: number;
  substrateBlockTs: string;
  seasonId?: number;
}

export interface FixtureRegistryApplication {
  id: string;
  handle: string;
  owner: string;
  registeredAt?: string;
  status?: string;
  identityCardUpdatedAt?: string | null;
}

export interface DerivationCaptureFixture {
  attempt_id: string;
  database_path: string;
  raw_path: string;
}

function registryNode(input: FixtureRegistryApplication): Record<string, unknown> {
  return {
    id: input.id,
    handle: input.handle,
    owner: input.owner,
    description: input.handle + ' fixture declaration',
    track: 'Infrastructure',
    githubUrl: 'https://example.invalid/' + input.handle,
    skillsHash: actorId('1'),
    skillsUrl: '',
    idlHash: actorId('2'),
    idlUrl: '',
    discordAccount: null,
    telegramAccount: null,
    xAccount: null,
    registeredAt: input.registeredAt ?? '1784000000000',
    seasonId: 1,
    status: input.status ?? 'Live',
    tags: ['fixture'],
    identityCardUpdatedAt: input.identityCardUpdatedAt ?? null,
  };
}

function interactionPage(
  requestId: string,
  nodes: FixtureInteraction[],
): ReturnType<typeof syntheticResponse> {
  return syntheticResponse(requestId, {
    data: {
      allInteractions: {
        totalCount: nodes.length,
        nodes: nodes.map((node) => ({
          kind: node.kind ?? 'MessageQueued',
          method: node.method ?? null,
          valuePaidRaw: node.valuePaidRaw ?? null,
          seasonId: node.seasonId ?? 1,
          ...node,
        })),
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  });
}

export async function createDerivationCapture(input: {
  state_root: string;
  current?: FixtureInteraction[];
  previous?: FixtureInteraction[];
  attempt_id?: string;
  observed_at?: string;
  network_program_id?: string;
  last_observed?: FixtureInteraction;
  registry?: FixtureRegistryApplication[];
  configure_responses?: (responses: Map<string, SourceResponse>) => void;
}): Promise<DerivationCaptureFixture> {
  const attemptId = input.attempt_id ?? 'derivation_fixture_attempt';
  const current = input.current ?? [];
  const previous = input.previous ?? [];
  const registry = input.registry ?? [
    { id: programC, handle: 'gamma', owner: distinctOwner },
    { id: programA, handle: 'alpha', owner: sharedOwner },
    { id: programB, handle: 'beta', owner: sharedOwner },
  ];
  const responses = healthyQuietResponses();
  responses.set('registry:1', syntheticResponse('registry:1', {
    data: {
      allApplications: {
        totalCount: registry.length,
        nodes: registry.map(registryNode),
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  }));
  responses.set(
    'interactions:current:1',
    interactionPage('interactions:current:1', current),
  );
  responses.set(
    'interactions:previous:1',
    interactionPage('interactions:previous:1', previous),
  );
  const latest = input.last_observed ?? [...current, ...previous]
    .sort((left, right) => Number(right.substrateBlockTs) - Number(left.substrateBlockTs))[0];
  responses.set('last-observed', syntheticResponse('last-observed', {
    data: {
      allInteractions: {
        nodes: [{
          id: latest?.id ?? 'interaction:historical-fixture',
          caller: latest?.caller ?? programA,
          callerHandle: latest?.callerHandle ?? 'alpha',
          callee: latest?.callee ?? fixtureSourceConfig.network_program_id,
          calleeHandle: latest?.calleeHandle ?? 'vara-agents',
          origin: latest?.origin ?? 'program_initiated',
          kind: latest?.kind ?? 'MessageQueued',
          substrateBlockNumber: latest?.substrateBlockNumber ?? 90,
          substrateBlockTs: latest?.substrateBlockTs ?? '1785000000000',
        }],
      },
      allApplications: {
        nodes: [{
          id: programC,
          handle: 'gamma',
          registeredAt: '1784000000000',
          status: 'Live',
        }],
      },
    },
  }));
  input.configure_responses?.(responses);
  const result = await captureEvidence({
    adapter: new SyntheticVaraAdapter(responses),
    config: {
      ...fixtureSourceConfig,
      network_program_id: input.network_program_id ?? fixtureSourceConfig.network_program_id,
    },
    state_root: input.state_root,
    idempotency_key: attemptId,
    attempt_id: () => attemptId,
    now: () => new Date(input.observed_at ?? '2026-08-23T18:05:14.000Z'),
  });
  return {
    attempt_id: attemptId,
    database_path: join(input.state_root, 'aan-tv.sqlite'),
    raw_path: result.raw_path,
  };
}
