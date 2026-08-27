import { generateKeyPairSync } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  canonicalManifestCoreBytes,
  canonicalReleaseBytes,
  publicationIdentity,
  signPublicationBytes,
  verifyPublicationSignature,
} from '../../../src/publications/index.js';

const core = {
  schema_version: 1 as const,
  publication_format_version: 'publication-v1' as const,
  method_release_sha256: 'a'.repeat(64),
  input_pack_sha256: 'b'.repeat(64),
  predecessor_publication_id: null,
  correction_of_publication_id: null,
  evidence: {
    source_id: 'vara-agent-network' as const,
    attempt_id: 'attempt-one',
    observed_at: '2026-08-27T07:35:12.137Z',
    cutoff_block: 22_834_129,
    window_start: '2026-08-13T07:35:12.137Z',
    window_end: '2026-08-27T07:35:12.137Z',
  },
  artifacts: {
    explanations: { path: 'explanations.json', sha256: 'f'.repeat(64) },
  },
};

describe('publication signatures', () => {
  it('verifies exact core bytes and rejects any changed byte', () => {
    const keys = generateKeyPairSync('ed25519');
    const bytes = canonicalManifestCoreBytes(core);
    const signature = signPublicationBytes({
      bytes,
      signed_path: 'manifest.core.json',
      publication_id: publicationIdentity(core),
      key_id: 'test-key-1',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
    });

    expect(verifyPublicationSignature({ bytes, signature })).toBe(true);
    expect(verifyPublicationSignature({
      bytes: Buffer.concat([bytes, Buffer.from('\n')]),
      signature,
    })).toBe(false);
  });

  it('signs the operational release separately from reproducible identity', () => {
    const keys = generateKeyPairSync('ed25519');
    const publicationId = publicationIdentity(core);
    const release = {
      schema_version: 1 as const,
      publication_id: publicationId,
      core_sha256: publicationId.slice(4),
      created_at: '2026-08-27T08:00:00.000Z',
      promoted_at: '2026-08-27T08:00:01.000Z',
      publisher_id: 'aan-tv',
      key_id: 'test-key-1',
    };
    const bytes = canonicalReleaseBytes(release);
    const signature = signPublicationBytes({
      bytes,
      signed_path: 'release.json',
      publication_id: publicationId,
      key_id: release.key_id,
      private_key: keys.privateKey,
      public_key: keys.publicKey,
    });

    expect(verifyPublicationSignature({ bytes, signature })).toBe(true);
    expect(publicationIdentity(core)).toBe(publicationId);
  });
});
