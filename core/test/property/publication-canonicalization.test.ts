import { describe, expect, it } from 'vitest';

import {
  canonicalManifestCoreBytes,
  publicationIdentity,
} from '../../src/publications/index.js';

const sha = (character: string): string => character.repeat(64);

describe('publication canonicalization properties', () => {
  it('is invariant to every tested object insertion order', () => {
    const artifactOrders = [
      ['normalization', 'traces', 'observations', 'explanations'],
      ['explanations', 'observations', 'traces', 'normalization'],
      ['traces', 'normalization', 'explanations', 'observations'],
    ];
    const artifactMaps = artifactOrders.map((names) => Object.fromEntries(names.map((name) => [name, {
      path: name + '.json',
      sha256: sha(name === 'normalization' ? '1' : name === 'traces' ? '2' : name === 'observations' ? '3' : '4'),
    }])));
    const cores = artifactMaps.map((artifacts) => ({
      schema_version: 1,
      publication_format_version: 'publication-v1',
      method_release_sha256: sha('a'),
      input_pack_sha256: sha('b'),
      predecessor_publication_id: null,
      correction_of_publication_id: null,
      evidence: {
        source_id: 'vara-agent-network',
        attempt_id: 'attempt-one',
        observed_at: '2026-08-27T07:35:12.137Z',
        cutoff_block: 22_834_129,
        window_start: '2026-08-13T07:35:12.137Z',
        window_end: '2026-08-27T07:35:12.137Z',
      },
      artifacts,
    }));
    expect(new Set(cores.map((core) => publicationIdentity(core))).size).toBe(1);
    expect(new Set(cores.map((core) => Buffer.from(canonicalManifestCoreBytes(core)).toString('hex'))).size)
      .toBe(1);
  });
});
