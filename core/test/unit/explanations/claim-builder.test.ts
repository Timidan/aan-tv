import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { buildExplanationClaim } from '../../../src/explanations/claim-builder.js';
import { ExplanationClaimSchema } from '../../../src/explanations/types.js';

const hash = (character: string): string => character.repeat(64);

describe('explanation claim builder', () => {
  test('content-addresses a strict claim independently of input set ordering', () => {
    const facts = {
      window_id: 'window_' + hash('1'),
      window_kind: 'current' as const,
      start: '2026-08-13T00:00:00.000Z',
      end: '2026-08-27T00:00:00.000Z',
      queued_message_observation_count: 0 as const,
      measurement_state: 'measured_zero' as const,
    };
    const first = buildExplanationClaim({
      kind: 'quiet_window',
      facts,
      evidence_ref_ids: ['evidence_' + hash('2'), 'evidence_' + hash('1')],
      limitation_ids: ['limitation_' + hash('4'), 'limitation_' + hash('3')],
    });
    const reordered = buildExplanationClaim({
      kind: 'quiet_window',
      facts,
      evidence_ref_ids: ['evidence_' + hash('1'), 'evidence_' + hash('2')],
      limitation_ids: ['limitation_' + hash('3'), 'limitation_' + hash('4')],
    });

    expect(first).toEqual(reordered);
    expect(first.evidence_ref_ids).toEqual([
      'evidence_' + hash('1'),
      'evidence_' + hash('2'),
    ]);
    expect(first.claim_id).toMatch(/^claim_[a-f0-9]{64}$/);
    expect(first.claim_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(Value.Check(ExplanationClaimSchema, first)).toBe(true);
  });

  test('rejects a fact shape outside the reviewed claim grammar', () => {
    expect(() => buildExplanationClaim({
      kind: 'quiet_window',
      facts: {
        window_id: 'window_' + hash('1'),
        window_kind: 'current',
        start: '2026-08-13T00:00:00.000Z',
        end: '2026-08-27T00:00:00.000Z',
        queued_message_observation_count: 0,
        measurement_state: 'measured_zero',
        ranking: 'cold',
      },
      evidence_ref_ids: ['evidence_' + hash('2')],
      limitation_ids: ['limitation_' + hash('3')],
    } as never)).toThrow('Explanation claim failed its public contract');
  });
});
