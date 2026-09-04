import { generateKeyPairSync } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  sha256Bytes,
  writeChecksumInventory,
  writeDurableFile,
} from '../../../src/capture/files.js';
import {
  buildAndPromotePublication,
  recomputePublication,
  verifyPublicationDirectory,
  type MethodRelease,
  type PublicationBuildStage,
  verifyPublicationIndex,
} from '../../../src/publications/index.js';
import { createDerivationCapture } from '../../helpers/derivation-fixture.js';

const directories: string[] = [];
const methodSource = Buffer.from('fixture method source');

function methodRelease(buildCharacter: string): MethodRelease {
  return {
    schema_version: 1,
    method_release_version: 'method-release-v1',
    source_commit: '1'.repeat(40),
    source_tree: '2'.repeat(40),
    lockfiles: [{ path: 'pnpm-lock.yaml', sha256: '3'.repeat(64) }],
    runtime: { node: 'v22.23.1', platform: 'linux', architecture: 'x64' },
    build_sha256: buildCharacter.repeat(64),
    source_release: {
      kind: 'embedded',
      path: 'method-source.json',
      sha256: sha256Bytes(methodSource),
    },
  };
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('immutable publication promotion', () => {
  it('builds and verifies a shadow candidate without moving either public pointer', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-candidate-'));
    directories.push(root);
    const stateRoot = join(root, 'state');
    const capture = await createDerivationCapture({ state_root: stateRoot });
    const databaseDirectory = join(stateRoot, 'db');
    const databasePath = join(databaseDirectory, 'aan-tv.sqlite');
    await mkdir(databaseDirectory);
    await rename(capture.database_path, databasePath);
    const keys = generateKeyPairSync('ed25519');
    const publicationRoot = join(root, 'publications');
    const buildInput = {
      database_path: databasePath,
      operational_status_path: join(stateRoot, 'operations', 'status.json'),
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
      method_release: methodRelease('4'),
      method_source: methodSource,
      editorial_inputs: [],
      publisher_id: 'aan-tv',
      key_id: 'candidate-test-key',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
    };
    const statusPath = join(stateRoot, 'operations', 'status.json');
    const statusBefore = await readFile(statusPath, 'utf8');

    const candidate = await buildAndPromotePublication({
      ...buildInput,
      promote: false,
    });

    expect(candidate.current_path).toBeNull();
    await expect(access(join(publicationRoot, candidate.publication_id))).resolves.toBeUndefined();
    await expect(access(join(publicationRoot, 'current.json'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
    expect(await readFile(statusPath, 'utf8')).toBe(statusBefore);

    const rotated = generateKeyPairSync('ed25519');
    const promoted = await buildAndPromotePublication({
      ...buildInput,
      key_id: 'candidate-rotated-key',
      private_key: rotated.privateKey,
      public_key: rotated.publicKey,
      trusted_public_keys: [keys.publicKey, rotated.publicKey],
    });
    expect(promoted.publication_id).toBe(candidate.publication_id);
    expect(promoted.current_path).toBe(join(publicationRoot, 'current.json'));
    const current = JSON.parse(await readFile(promoted.current_path!, 'utf8')) as unknown;
    expect(verifyPublicationIndex({
      value: current,
      trusted_public_key: [keys.publicKey, rotated.publicKey],
    })).toBe(true);
    expect(verifyPublicationIndex({ value: current, trusted_public_key: keys.publicKey })).toBe(false);
  }, 30_000);

  it('signs, validates, stores, and atomically selects one publication', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-promotion-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: join(root, 'state') });
    const keys = generateKeyPairSync('ed25519');
    const publicationRoot = join(root, 'publications');
    const result = await buildAndPromotePublication({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
      publication_root: publicationRoot,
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
      method_release: methodRelease('4'),
      method_source: methodSource,
      editorial_inputs: [],
      publisher_id: 'aan-tv',
      key_id: 'test-key-1',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
      now: () => new Date('2026-08-27T08:00:00.000Z'),
    });

    expect(result.publication_id).toMatch(/^pub_[a-f0-9]{64}$/);
    const manifest = JSON.parse(
      await readFile(join(result.publication_path, 'manifest.core.json'), 'utf8'),
    ) as { artifacts: Record<string, { path: string; sha256: string }> };
    expect(manifest.artifacts.activity).toMatchObject({
      path: 'activity.json',
      sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    await expect(access(join(result.publication_path, 'schemas', 'activity-event.schema.json')))
      .resolves.toBeUndefined();
    await expect(verifyPublicationDirectory(result.publication_path, {
      trusted_public_key: keys.publicKey,
    })).resolves.toMatchObject({
      publication_id: result.publication_id,
      valid: true,
    });
    const wrongKeys = generateKeyPairSync('ed25519');
    await expect(verifyPublicationDirectory(result.publication_path, {
      trusted_public_key: wrongKeys.publicKey,
    })).rejects.toThrow(/trusted public key/i);
    const current = JSON.parse(
      await readFile(join(publicationRoot, 'current.json'), 'utf8'),
    ) as { index: { current_publication_id: string } };
    expect(current.index.current_publication_id).toBe(result.publication_id);
    expect(verifyPublicationIndex({ value: current, trusted_public_key: keys.publicKey })).toBe(true);
    const status = JSON.parse(
      await readFile(join(root, 'state', 'operations', 'status.json'), 'utf8'),
    ) as { current_publication_id: string; publication_evidence_cutoff_block: number };
    expect(status).toMatchObject({
      current_publication_id: result.publication_id,
      publication_evidence_cutoff_block: 100,
    });

    const recomputed = await recomputePublication({
      publication_path: result.publication_path,
      clean_root: join(root, 'recomputed'),
      trusted_public_key: keys.publicKey,
      method_release: {
        ...methodRelease('4'),
        runtime: { node: 'v22.99.0', platform: 'darwin', architecture: 'arm64' },
      },
    });
    expect(recomputed.publication_id).toBe(result.publication_id);
    expect(await readFile(join(recomputed.publication_path, 'manifest.core.json')))
      .toEqual(await readFile(join(result.publication_path, 'manifest.core.json')));
    await expect(recomputePublication({
      publication_path: result.publication_path,
      clean_root: join(root, 'wrong-method'),
      trusted_public_key: keys.publicKey,
      method_release: methodRelease('5'),
    })).rejects.toThrow(/Method release did not match/i);

    await writeDurableFile(
      join(result.publication_path, 'schemas', 'participants.json'),
      '{}',
    );
    await rm(join(result.publication_path, 'checksums.json'));
    await writeChecksumInventory(result.publication_path);
    await expect(verifyPublicationDirectory(result.publication_path, {
      trusted_public_key: keys.publicKey,
    })).rejects.toThrow(/schema inventory was not exact/i);
  }, 30_000);

  it('never moves current when any pre-cutover stage is interrupted', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-promotion-failure-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: join(root, 'state') });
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
      key_id: 'test-key-1',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
      now: () => new Date('2026-08-27T08:00:00.000Z'),
    };
    const accepted = await buildAndPromotePublication({
      ...common,
      method_release: methodRelease('4'),
    });
    const stages: PublicationBuildStage[] = [
      'after_staging_created',
      'after_input_pack',
      'after_artifacts',
      'after_manifest',
      'after_signatures',
      'after_validation',
      'before_current_pointer',
    ];
    const buildCharacters = ['5', '6', '7', '8', '9', 'a', 'b'];
    for (const [index, stage] of stages.entries()) {
      await expect(buildAndPromotePublication({
        ...common,
        method_release: methodRelease(buildCharacters[index]!),
        failpoint: (point) => {
          if (point === stage) throw new Error('injected:' + stage);
        },
      })).rejects.toThrow('injected:' + stage);
      const current = JSON.parse(
        await readFile(join(publicationRoot, 'current.json'), 'utf8'),
      ) as { index: { current_publication_id: string } };
      expect(current.index.current_publication_id).toBe(accepted.publication_id);
    }

    for (const [stage, buildCharacter] of [
      ['after_manifest', 'c'],
      ['before_current_pointer', 'd'],
    ] as const) {
      const release = methodRelease(buildCharacter);
      await expect(buildAndPromotePublication({
        ...common,
        method_release: release,
        failpoint: (point) => {
          if (point === stage) throw new Error('recoverable:' + stage);
        },
      })).rejects.toThrow('recoverable:' + stage);
      const recovered = await buildAndPromotePublication({
        ...common,
        method_release: release,
      });
      const current = JSON.parse(
        await readFile(join(publicationRoot, 'current.json'), 'utf8'),
      ) as { index: { current_publication_id: string } };
      expect(current.index.current_publication_id).toBe(recovered.publication_id);
    }
  }, 120_000);

  it('merges publication fields into the freshest live operational status', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-promotion-status-'));
    directories.push(root);
    const stateRoot = join(root, 'state');
    const capture = await createDerivationCapture({ state_root: stateRoot });
    const keys = generateKeyPairSync('ed25519');
    const result = await buildAndPromotePublication({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
      publication_root: join(root, 'publications'),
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
      method_release: methodRelease('e'),
      method_source: methodSource,
      editorial_inputs: [],
      publisher_id: 'aan-tv',
      key_id: 'test-key-1',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
      now: () => new Date('2026-08-27T08:00:00.000Z'),
      failpoint: async (stage) => {
        if (stage !== 'after_artifacts') return;
        await createDerivationCapture({
          state_root: stateRoot,
          attempt_id: 'concurrent-status-attempt',
          observed_at: '2026-08-24T18:05:14.000Z',
        });
      },
    });
    const status = JSON.parse(
      await readFile(join(stateRoot, 'operations', 'status.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(status).toMatchObject({
      attempt_id: 'concurrent-status-attempt',
      observed_at: '2026-08-24T18:05:14.000Z',
      current_publication_id: result.publication_id,
      publication_evidence_cutoff_block: 100,
    });
  }, 30_000);
});
