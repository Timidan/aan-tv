import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { sha256Bytes } from '../../../src/capture/files.js';
import { contentSha256 } from '../../../src/evidence/canonical.js';
import {
  derivePublicationArtifacts,
  exportInputPack,
  validateActivityArtifact,
  verifyInputPack,
  type MethodRelease,
} from '../../../src/publications/index.js';
import {
  createDerivationCapture,
  programA,
  programB,
} from '../../helpers/derivation-fixture.js';

const directories: string[] = [];
const methodSource = Buffer.from('fixture method source');
const methodRelease: MethodRelease = {
  schema_version: 1,
  method_release_version: 'method-release-v1',
  source_commit: '1'.repeat(40),
  source_tree: '2'.repeat(40),
  lockfiles: [{ path: 'pnpm-lock.yaml', sha256: '3'.repeat(64) }],
  runtime: { node: 'v22.23.1', platform: 'linux', architecture: 'x64' },
  build_sha256: '4'.repeat(64),
  source_release: {
    kind: 'embedded',
    path: 'method-source.json',
    sha256: sha256Bytes(methodSource),
  },
};

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('clean-room publication derivation', () => {
  it('recomputes identical artifacts after relocating the public input pack', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-clean-room-'));
    directories.push(root);
    const capture = await createDerivationCapture({
      state_root: join(root, 'state'),
      current: [{
        id: 'interaction:one',
        caller: programA,
        callerHandle: 'alpha',
        callerKind: 'Program',
        callee: programB,
        calleeHandle: 'beta',
        origin: 'program_initiated',
        substrateBlockNumber: 99,
        substrateBlockTs: String(Date.parse('2026-08-09T18:05:15.000Z')),
      }],
    });
    const packPath = join(root, 'bundle-a', 'input-pack');
    await exportInputPack({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
      output_path: packPath,
      method_config: {
        schema_version: 1,
        method_version: 'aan-tv-method-v1',
        cutoff_at: '2026-08-23T18:05:14.000Z',
        trailing_window_days: 14,
        identity_version: 'identity-v1',
        normalization_version: 'normalization-v1',
        trace_version: 'trace-v1',
        observation_version: 'observation-v1',
        explanation_version: 'explanation-v1',
      },
      method_release: methodRelease,
      method_source: methodSource,
      editorial_inputs: [],
    });

    const first = await derivePublicationArtifacts({
      input_pack_path: packPath,
      clean_path: join(root, 'clean-a'),
    });
    const relocatedPath = join(root, 'bundle-b', 'input-pack');
    await import('node:fs/promises').then(({ cp }) => cp(packPath, relocatedPath, { recursive: true }));
    const second = await derivePublicationArtifacts({
      input_pack_path: relocatedPath,
      clean_path: join(root, 'clean-b'),
    });

    expect(second.artifacts).toEqual(first.artifacts);
    expect(second.checksums).toEqual(first.checksums);
    expect(first.artifacts.activity).toMatchObject({
      normalization_version: 'activity-v1',
      participants: expect.any(Array),
      programs: expect.any(Array),
      events: [expect.objectContaining({
        event_kind: 'program_message_sent',
        capabilities: {
          method: expect.objectContaining({ state: 'unavailable' }),
          value_paid_raw: expect.objectContaining({ state: 'unavailable' }),
          payload: expect.objectContaining({ state: 'unavailable' }),
          reply_reference: expect.objectContaining({ state: 'unavailable' }),
          outcome: expect.objectContaining({ state: 'unavailable' }),
          causality: expect.objectContaining({ state: 'unavailable' }),
        },
      })],
    });
    for (const artifact of Object.values(first.checksums)) {
      const firstBytes = await readFile(join(first.output_path, artifact.path));
      const secondBytes = await readFile(join(second.output_path, artifact.path));
      expect(secondBytes).toEqual(firstBytes);
    }

    const pack = await verifyInputPack(packPath, { replay_capture: true });
    expect(pack.accepted_capture).not.toBeNull();
    const overclaim = structuredClone(first.artifacts.activity);
    overclaim.events[0]!.summary += ' and completed the task';
    const { artifact_sha256: ignored, ...overclaimBody } = overclaim;
    void ignored;
    overclaim.artifact_sha256 = contentSha256(overclaimBody);
    await expect(validateActivityArtifact({
      activity: overclaim,
      capability_contract: pack.capability_contract,
      capability_contract_sha256: pack.capability_contract_sha256,
      accepted_capture: pack.accepted_capture!,
    })).rejects.toThrow(/diverged from canonical raw normalization/i);

    const sourceMutation = structuredClone(first.artifacts.activity);
    sourceMutation.events[0]!.block_number = 42;
    const { artifact_sha256: oldHash, ...sourceMutationBody } = sourceMutation;
    void oldHash;
    sourceMutation.artifact_sha256 = contentSha256(sourceMutationBody);
    await expect(validateActivityArtifact({
      activity: sourceMutation,
      capability_contract: pack.capability_contract,
      capability_contract_sha256: pack.capability_contract_sha256,
      accepted_capture: pack.accepted_capture!,
    })).rejects.toThrow(/diverged from canonical raw normalization/i);
  }, 30_000);
});
