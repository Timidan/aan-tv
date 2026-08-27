import { describe, expect, test } from 'vitest';

import {
  createModelSelectionRequest,
  validateModelSelectionOutput,
  type ExplanationClaim,
} from '../../../src/explanations/index.js';

const hash = (character: string): string => character.repeat(64);

function quietClaim(character: string): ExplanationClaim {
  return {
    claim_id: 'claim_' + hash(character),
    claim_sha256: hash(character),
    kind: 'quiet_window',
    facts: {
      window_id: 'window_' + hash('1'),
      window_kind: 'current',
      start: '2026-08-13T00:00:00.000Z',
      end: '2026-08-27T00:00:00.000Z',
      queued_message_observation_count: 0,
      measurement_state: 'measured_zero',
    },
    evidence_ref_ids: ['evidence_' + hash('2')],
    limitation_ids: ['limitation_' + hash('3')],
  };
}

describe('optional explanation model output boundary', () => {
  test('accepts only a reviewed style and an exact permutation of existing claims', () => {
    const claims = [quietClaim('b'), quietClaim('a')];
    const request = createModelSelectionRequest({
      explanation_id: 'explanation_' + hash('4'),
      explanation_sha256: hash('5'),
      claims,
    }, 'normal_user');

    expect(request.required_claim_ids).toEqual([
      'claim_' + hash('a'),
      'claim_' + hash('b'),
    ]);
    expect(validateModelSelectionOutput(request, {
      schema_version: 1,
      explanation_id: request.explanation_id,
      explanation_sha256: request.explanation_sha256,
      audience: 'normal_user',
      style: 'plain',
      ordered_claim_ids: [...request.required_claim_ids].reverse(),
    }).ordered_claim_ids).toEqual([...request.required_claim_ids].reverse());
  });

  test('rejects missing, duplicate, unknown, or newly invented model material', () => {
    const request = createModelSelectionRequest({
      explanation_id: 'explanation_' + hash('4'),
      explanation_sha256: hash('5'),
      claims: [quietClaim('a'), quietClaim('b')],
    }, 'developer');
    const base = {
      schema_version: 1,
      explanation_id: request.explanation_id,
      explanation_sha256: request.explanation_sha256,
      audience: 'developer',
      style: 'evidence_first',
      ordered_claim_ids: request.required_claim_ids,
    };

    expect(() => validateModelSelectionOutput(request, {
      ...base,
      ordered_claim_ids: request.required_claim_ids.slice(0, 1),
    })).toThrow();
    expect(() => validateModelSelectionOutput(request, {
      ...base,
      ordered_claim_ids: [request.required_claim_ids[0], request.required_claim_ids[0]],
    })).toThrow();
    expect(() => validateModelSelectionOutput(request, {
      ...base,
      ordered_claim_ids: [...request.required_claim_ids, 'claim_' + hash('f')],
    })).toThrow();
    expect(() => validateModelSelectionOutput(request, {
      ...base,
      prose: 'Agent A successfully paid Agent B.',
      new_entities: ['0x' + hash('e')],
      latency_ms: 42,
    })).toThrow();
  });

  test('binds model output to the exact explanation hash and audience', () => {
    const request = createModelSelectionRequest({
      explanation_id: 'explanation_' + hash('4'),
      explanation_sha256: hash('5'),
      claims: [quietClaim('a')],
    }, 'normal_user');
    const base = {
      schema_version: 1,
      explanation_id: request.explanation_id,
      explanation_sha256: request.explanation_sha256,
      audience: request.audience,
      style: 'compact',
      ordered_claim_ids: request.required_claim_ids,
    };

    expect(() => validateModelSelectionOutput(request, {
      ...base,
      explanation_sha256: hash('9'),
    })).toThrow();
    expect(() => validateModelSelectionOutput(request, {
      ...base,
      audience: 'developer',
    })).toThrow();
  });
});
