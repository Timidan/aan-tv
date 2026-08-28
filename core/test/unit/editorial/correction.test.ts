import { describe, expect, it } from 'vitest';

import {
  correctionApprovalContentSha256,
  parseCorrectionJson,
} from '../../../src/editorial/correction.js';
import { buildEditorialArtifacts } from '../../../src/editorial/build.js';

const target = 'pub_' + 'a'.repeat(64);

function source(overrides: Record<string, unknown> = {}): string {
  const content = {
    schema_version: 1 as const,
    input_kind: 'correction' as const,
    target_publication_id: target,
    reason: 'editorial_error' as const,
    summary: 'The prior Edition used wording that exceeded the cited observation.',
    evidence_refs: [{
      label: 'observation',
      kind: 'observation' as const,
      id: 'obs_' + 'b'.repeat(64),
      publication_id: target,
    }],
    dispute_case_id: null,
    ...overrides,
  };
  return JSON.stringify({
    ...content,
    approval: {
      approved_by: 'publisher-01',
      approved_at: '2026-08-28T00:00:00.000Z',
      content_sha256: correctionApprovalContentSha256(content),
    },
  }, null, 2) + '\n';
}

describe('immutable correction source', () => {
  it('binds human approval to one target Publication and exact correction content', () => {
    expect(parseCorrectionJson(source(), 'editorial/corrections/fix-001.json')).toMatchObject({
      input_kind: 'correction',
      target_publication_id: target,
      approval: { approved_by: 'publisher-01' },
    });
  });

  it('rejects evidence from a different Publication', () => {
    expect(() => parseCorrectionJson(source({
      evidence_refs: [{
        label: 'observation',
        kind: 'observation',
        id: 'obs_' + 'b'.repeat(64),
        publication_id: 'pub_' + 'c'.repeat(64),
      }],
    }), 'editorial/corrections/fix-001.json')).toThrow(/target Publication/i);
  });

  it('rejects two source files that derive the same correction identity', () => {
    const first = parseCorrectionJson(source(), 'editorial/corrections/fix-001.json');
    const second = parseCorrectionJson(source(), 'editorial/corrections/fix-001-copy.json');
    expect(() => buildEditorialArtifacts([first, second])).toThrow(/identity was duplicated/i);
  });
});
