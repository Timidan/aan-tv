import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { buildExplanationLimitation } from '../../../src/explanations/limitations.js';
import { ExplanationLimitationSchema } from '../../../src/explanations/types.js';

const evidence = (character: string): string => 'evidence_' + character.repeat(64);

describe('explanation limitations', () => {
  test('binds reviewed text to a stable code and canonical evidence set', () => {
    const first = buildExplanationLimitation(
      'outcome_not_exposed',
      [evidence('2'), evidence('1'), evidence('2')],
    );
    const reordered = buildExplanationLimitation(
      'outcome_not_exposed',
      [evidence('1'), evidence('2')],
    );

    expect(first).toEqual(reordered);
    expect(first.text).toBe('The captured source does not expose execution outcomes.');
    expect(first.evidence_ref_ids).toEqual([evidence('1'), evidence('2')]);
    expect(first.limitation_id).toMatch(/^limitation_[a-f0-9]{64}$/);
    expect(Value.Check(ExplanationLimitationSchema, first)).toBe(true);
  });

  test('rejects an unanchored limitation instead of emitting generic caveat prose', () => {
    expect(() => buildExplanationLimitation('window_bounded', [])).toThrow(
      'Explanation limitation requires evidence',
    );
  });
});
