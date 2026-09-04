import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { sha256Bytes, writeChecksumInventory } from '../../../src/capture/files.js';
import { canonicalJson } from '../../../src/evidence/canonical.js';
import {
  exportInputPack,
  verifyInputPack,
  type MethodRelease,
} from '../../../src/publications/index.js';
import { assertPublicRequestManifest } from '../../../src/publications/input-pack.js';
import { checksumFiles, listRegularFiles } from '../../../src/publications/checksums.js';
import { createDerivationCapture } from '../../helpers/derivation-fixture.js';

const directories: string[] = [];
const methodSource = Buffer.from('fixture method source');

const methodRelease: MethodRelease = {
  schema_version: 1,
  method_release_version: 'method-release-v1',
  source_commit: '1'.repeat(40),
  source_tree: '2'.repeat(40),
  lockfiles: [{ path: 'pnpm-lock.yaml', sha256: '3'.repeat(64) }],
  runtime: {
    node: 'v22.23.1',
    platform: 'linux',
    architecture: 'x64',
  },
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

describe('public input pack', () => {
  it('rejects failed-exchange operator details and secret-bearing URLs', () => {
    expect(() => assertPublicRequestManifest({
      schema_version: 1,
      exchanges: [],
      failures: [{
        request_url: 'https://source.invalid/graphql?api_key=secret',
        error_message: 'request failed with secret',
      }],
    })).toThrow(/failed source exchanges/i);
  });

  it('exports exact response bytes into a portable content-addressed pack', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-pack-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: join(root, 'state') });
    const firstPath = join(root, 'first');
    const secondPath = join(root, 'second');
    const input = {
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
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
      method_release: methodRelease,
      method_source: methodSource,
      editorial_inputs: [],
    };
    const first = await exportInputPack({ ...input, output_path: firstPath });
    const second = await exportInputPack({ ...input, output_path: secondPath });

    expect(second.input_pack_sha256).toBe(first.input_pack_sha256);
    await expect(verifyInputPack(firstPath)).resolves.toMatchObject({
      input_pack_sha256: first.input_pack_sha256,
      attempt_id: capture.attempt_id,
      capability_contract: {
        source_id: 'vara-agent-network',
        capabilities: expect.arrayContaining([
          expect.objectContaining({ key: 'interaction.outcome', state: 'unavailable' }),
        ]),
      },
    });

    const sourceManifest = JSON.parse(
      await readFile(join(capture.raw_path, 'requests.json'), 'utf8'),
    ) as { exchanges: Array<{ request_id: string; response_body_path: string }> };
    expect(sourceManifest.exchanges.map((item) => item.request_id)).toEqual(
      expect.arrayContaining([
        'participants:1',
        'registry:1',
        'chat-messages:current:1',
        'project-review-comments:current:1',
        'interactions:current:1',
      ]),
    );
    const exchange = sourceManifest.exchanges.find((item) => item.request_id === 'registry:1')!;
    const sourceBytes = await readFile(join(capture.raw_path, exchange.response_body_path));
    const exportedBytes = await readFile(join(firstPath, 'raw', exchange.response_body_path));
    expect(sha256Bytes(exportedBytes)).toBe(sha256Bytes(sourceBytes));

    const publicAttempt = await readFile(join(firstPath, 'raw', 'attempt.json'), 'utf8');
    expect(publicAttempt).not.toContain(capture.raw_path);
    expect(publicAttempt).toContain('"raw_root":"publication-input-pack://raw"');
    await expect(readFile(join(firstPath, 'raw', 'operational-status.json'))).rejects
      .toMatchObject({ code: 'ENOENT' });
    await expect(readFile(join(firstPath, 'raw', 'failure.json'))).rejects
      .toMatchObject({ code: 'ENOENT' });

    const secondAttemptPath = join(secondPath, 'raw', 'attempt.json');
    const unaccepted = JSON.parse(await readFile(secondAttemptPath, 'utf8')) as {
      source_id: string;
      disposition: string;
    };
    unaccepted.source_id = 'not-vara';
    unaccepted.disposition = 'withheld';
    await writeFile(secondAttemptPath, canonicalJson(unaccepted));
    await unlink(join(secondPath, 'raw', 'checksums.json'));
    await writeChecksumInventory(join(secondPath, 'raw'));
    const secondPack = JSON.parse(await readFile(join(secondPath, 'checksums.json'), 'utf8')) as {
      entries: unknown[];
    };
    secondPack.entries = await checksumFiles(
      secondPath,
      (await listRegularFiles(secondPath)).filter((path) => path !== 'checksums.json'),
    );
    await writeFile(join(secondPath, 'checksums.json'), canonicalJson(secondPack));
    await expect(verifyInputPack(secondPath)).rejects
      .toThrow(/not an accepted Vara attempt/i);
  });

  it('rejects a single changed input byte', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-tamper-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: join(root, 'state') });
    const packPath = join(root, 'pack');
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
    await writeFile(join(packPath, 'raw', 'responses', '0001-health.body'), '{}');

    await expect(verifyInputPack(packPath)).rejects.toThrow(/checksum mismatch/i);
  });

  it('rejects operator-only raw files even when every checksum is internally consistent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-publication-private-file-'));
    directories.push(root);
    const capture = await createDerivationCapture({ state_root: join(root, 'state') });
    const packPath = join(root, 'pack');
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
    await writeFile(join(packPath, 'raw', 'failure.json'), '{"secret":"operator-only"}');
    await unlink(join(packPath, 'raw', 'checksums.json'));
    await writeChecksumInventory(join(packPath, 'raw'));
    const pack = JSON.parse(await readFile(join(packPath, 'checksums.json'), 'utf8')) as {
      entries: unknown[];
    };
    const paths = (await listRegularFiles(packPath)).filter((path) => path !== 'checksums.json');
    pack.entries = await checksumFiles(packPath, paths);
    await writeFile(join(packPath, 'checksums.json'), canonicalJson(pack));

    await expect(verifyInputPack(packPath)).rejects.toThrow(/non-public raw files.*failure\.json/i);
  });
});
