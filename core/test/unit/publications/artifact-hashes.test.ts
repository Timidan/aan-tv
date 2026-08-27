import { describe, expect, it } from 'vitest';

import { contentSha256 } from '../../../src/evidence/canonical.js';
import { buildTraceArtifact } from '../../../src/traces/index.js';
import { validateDerivedArtifactHashes } from '../../../src/publications/validate.js';
import { traceNormalization } from '../../helpers/trace-fixture.js';

describe('publication derived-artifact hashes', () => {
  it('rejects a structurally valid parent whose declared content hash is stale', () => {
    const fixture = traceNormalization([]);
    const { input_sha256: ignored, ...body } = fixture;
    void ignored;
    const normalization = { ...fixture, input_sha256: contentSha256(body) };
    const traces = buildTraceArtifact(normalization);
    const tampered = { ...normalization, observed_at: '2026-08-23T18:05:15.000Z' };

    expect(() => validateDerivedArtifactHashes({
      normalization: tampered,
      traces,
      observations: {} as never,
    })).toThrow(/normalization self-hash/i);
  });
});
