import { describe, expect, it } from 'vitest';

import {
  canonicalManifestCoreBytes,
  publicationIdentity,
} from '../../../src/publications/index.js';

describe('publication canonical core', () => {
  it('derives one stable identity from logically identical core manifests', () => {
    const first = {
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
        observations: { path: 'observations.json', sha256: 'e'.repeat(64) },
      },
    };
    const reordered = {
      artifacts: {
        observations: { sha256: 'e'.repeat(64), path: 'observations.json' },
        explanations: { sha256: 'f'.repeat(64), path: 'explanations.json' },
      },
      evidence: {
        window_end: '2026-08-27T07:35:12.137Z',
        window_start: '2026-08-13T07:35:12.137Z',
        cutoff_block: 22_834_129,
        observed_at: '2026-08-27T07:35:12.137Z',
        attempt_id: 'attempt-one',
        source_id: 'vara-agent-network' as const,
      },
      correction_of_publication_id: null,
      predecessor_publication_id: null,
      input_pack_sha256: 'b'.repeat(64),
      method_release_sha256: 'a'.repeat(64),
      publication_format_version: 'publication-v1' as const,
      schema_version: 1 as const,
    };

    const firstBytes = canonicalManifestCoreBytes(first);
    const secondBytes = canonicalManifestCoreBytes(reordered);
    expect(secondBytes).toEqual(firstBytes);
    expect(publicationIdentity(first)).toEqual(publicationIdentity(reordered));
    expect(publicationIdentity(first)).toMatch(/^pub_[a-f0-9]{64}$/);
    expect(firstBytes.at(-1)).not.toBe(0x0a);
  });

  it('rejects circular or operational identity fields in the core manifest', () => {
    const invalid = {
      schema_version: 1,
      publication_format_version: 'publication-v1',
      publication_id: 'pub_' + 'a'.repeat(64),
      created_at: '2026-08-27T08:00:00.000Z',
    };

    expect(() => canonicalManifestCoreBytes(invalid)).toThrow(/operational field/i);
  });
});
