import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  loadTrustedPublicKeys,
  trustedPublicKeyIdentities,
} from '../../../src/publications/index.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function trustDirectory(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'aan-trust-'));
  directories.push(root);
  const path = join(root, 'trusted');
  await mkdir(path);
  return path;
}

describe('publication trust keyring', () => {
  it('loads multiple Ed25519 anchors while keeping one-file deployments compatible', async () => {
    const root = await trustDirectory();
    const first = generateKeyPairSync('ed25519');
    const second = generateKeyPairSync('ed25519');
    const firstPath = join(root, '2026-08.pem');
    await writeFile(firstPath, first.publicKey.export({ type: 'spki', format: 'pem' }));
    await writeFile(
      join(root, '2027-02.pem'),
      second.publicKey.export({ type: 'spki', format: 'pem' }),
    );

    const ring = await loadTrustedPublicKeys(root);
    expect(ring).toHaveLength(2);
    expect(trustedPublicKeyIdentities(ring).size).toBe(2);
    expect(await loadTrustedPublicKeys(firstPath)).toHaveLength(1);
  });

  it('rejects duplicate and non-Ed25519 anchors', async () => {
    const duplicateRoot = await trustDirectory();
    const key = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' });
    await writeFile(join(duplicateRoot, 'one.pem'), key);
    await writeFile(join(duplicateRoot, 'two.pem'), key);
    await expect(loadTrustedPublicKeys(duplicateRoot)).rejects.toThrow('duplicate');

    const wrongRoot = await trustDirectory();
    const wrong = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    await writeFile(join(wrongRoot, 'rsa.pem'), wrong.export({ type: 'spki', format: 'pem' }));
    await expect(loadTrustedPublicKeys(wrongRoot)).rejects.toThrow('Ed25519');
  });
});
