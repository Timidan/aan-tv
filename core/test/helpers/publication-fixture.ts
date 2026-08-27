import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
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
} from './derivation-fixture.js';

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
  cleanup: () => Promise<void>;
}

export async function createPublicationFixture(): Promise<PublicationFixture> {
  const root = await mkdtemp(join(tmpdir(), 'aan-api-fixture-'));
  const stateRoot = join(root, 'state');
  const capture = await createDerivationCapture({
    state_root: stateRoot,
    current: [{
      id: 'interaction:current-one',
      caller: programA,
      callerHandle: 'alpha',
      callerKind: 'Program',
      callee: programB,
      calleeHandle: 'beta',
      origin: 'program_initiated',
      substrateBlockNumber: 99,
      substrateBlockTs: String(Date.parse('2026-08-20T18:05:15.000Z')),
    }],
    previous: [{
      id: 'interaction:previous-one',
      caller: programB,
      callerHandle: 'beta',
      callerKind: 'Program',
      callee: programA,
      calleeHandle: 'alpha',
      origin: 'program_initiated',
      substrateBlockNumber: 89,
      substrateBlockTs: String(Date.parse('2026-08-06T18:05:15.000Z')),
    }],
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
      cutoff_at: '2026-08-23T18:05:14.000Z',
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
  const second = await buildAndPromotePublication({
    ...common,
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
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
