import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { buildExplanationEvidence } from '../../../src/explanations/evidence.js';
import { ExplanationEvidenceSchema } from '../../../src/explanations/types.js';

const hash = (character: string): string => character.repeat(64);

describe('explanation evidence references', () => {
  test('content-addresses the exact immutable observation locator', () => {
    const evidence = buildExplanationEvidence({
      kind: 'observation',
      observation_id: 'obs_' + hash('1'),
      observation_fact_sha256: hash('2'),
      window_kind: 'current',
      observed_at: '2026-08-13T00:00:00.000Z',
      raw_locator: {
        attempt_id: 'attempt-1',
        request_id: 'interactions:current:1',
        response_body_sha256: hash('3'),
        json_pointer: '/data/allInteractions/nodes/0',
      },
    });

    expect(evidence.evidence_ref_id).toMatch(/^evidence_[a-f0-9]{64}$/);
    expect(Value.Check(ExplanationEvidenceSchema, evidence)).toBe(true);
    expect(buildExplanationEvidence({
      kind: 'observation',
      observation_id: 'obs_' + hash('1'),
      observation_fact_sha256: hash('2'),
      window_kind: 'current',
      observed_at: '2026-08-13T00:00:00.000Z',
      raw_locator: {
        attempt_id: 'attempt-1',
        request_id: 'interactions:current:1',
        response_body_sha256: hash('3'),
        json_pointer: '/data/allInteractions/nodes/0',
      },
    })).toEqual(evidence);
  });

  test('rejects evidence outside the reviewed union', () => {
    expect(() => buildExplanationEvidence({
      kind: 'opinion',
      text: 'looks successful',
    } as never)).toThrow('Explanation evidence failed its public contract');
  });
});
