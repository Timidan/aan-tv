import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import {
  SignalRecordSchema,
  assertNeutralObservationVocabulary,
} from '../../src/observations/types.js';

const hash = (character: string): string => character.repeat(64);

function measuredSignal() {
  return {
    signal_series_id: 'series_' + hash('1'),
    signal_observation_id: 'signal_' + hash('2'),
    family: 'activity',
    metric: 'queued_message_observations',
    window_kind: 'current',
    lens: { kind: 'raw' },
    state: 'measured',
    measure: { kind: 'count', value: 0, numerator: 0, denominator: null },
    derivation_rule: { name: 'queued-message-count', version: 'activity-v1' },
    candidate_set_sha256: hash('3'),
    membership_set_sha256: hash('4'),
    filter: {
      universe: 'normalized_interaction_observations',
      endpoint_scope: 'all_observed_actors',
      origin: null,
      declared_owner_relation: null,
    },
    accounting: { candidate_count: 0, included_count: 0, exclusions: [] },
    evidence_refs: ['normalization:' + hash('5')],
    reason_codes: ['complete_interaction_window_no_observations'],
    signal_sha256: hash('6'),
  };
}

describe('neutral signal contract', () => {
  test('distinguishes a measured zero from unavailable expression', () => {
    const measured = measuredSignal();
    const unavailable = {
      ...measured,
      signal_series_id: 'series_' + hash('7'),
      signal_observation_id: 'signal_' + hash('8'),
      family: 'expression',
      metric: 'chat_messages',
      state: 'unavailable',
      measure: { kind: 'unavailable', value: null, numerator: null, denominator: null },
      membership_set_sha256: null,
      accounting: { candidate_count: null, included_count: null, exclusions: [] },
      reason_codes: ['expression_source_not_in_capture_contract'],
      signal_sha256: hash('9'),
    };

    expect(Value.Check(SignalRecordSchema, measured)).toBe(true);
    expect(Value.Check(SignalRecordSchema, unavailable)).toBe(true);
    expect(Value.Check(SignalRecordSchema, {
      ...unavailable,
      measure: { kind: 'count', value: 0, numerator: 0, denominator: null },
    })).toBe(false);
  });

  test('keeps expression coordinates structurally unavailable', () => {
    expect(Value.Check(SignalRecordSchema, {
      ...measuredSignal(),
      family: 'expression',
      metric: 'chat_messages',
    })).toBe(false);
  });

  test('keeps expression-derived momentum structurally unavailable', () => {
    expect(Value.Check(SignalRecordSchema, {
      ...measuredSignal(),
      family: 'momentum',
      metric: 'chat_messages_change',
      window_kind: 'current_vs_previous',
      measure: {
        kind: 'comparison',
        current_signal_observation_id: 'signal_' + hash('a'),
        previous_signal_observation_id: 'signal_' + hash('b'),
        current_membership_set_sha256: hash('c'),
        previous_membership_set_sha256: hash('d'),
        current: 0,
        previous: 0,
        absolute_delta: 0,
        comparison_kind: 'both_zero',
        relative_delta: {
          state: 'undefined',
          numerator: 0,
          denominator: 0,
          value: null,
          reason_code: 'zero_baseline',
        },
        membership_change: null,
      },
    })).toBe(false);
  });

  test('represents momentum as exact integers and an explicit zero baseline', () => {
    const signal = {
      ...measuredSignal(),
      signal_series_id: 'series_' + hash('a'),
      signal_observation_id: 'signal_' + hash('b'),
      family: 'momentum',
      metric: 'queued_message_observations_change',
      window_kind: 'current_vs_previous',
      measure: {
        kind: 'comparison',
        current_signal_observation_id: 'signal_' + hash('c'),
        previous_signal_observation_id: 'signal_' + hash('d'),
        current_membership_set_sha256: hash('e'),
        previous_membership_set_sha256: hash('f'),
        current: 3,
        previous: 0,
        absolute_delta: 3,
        comparison_kind: 'from_zero',
        relative_delta: {
          state: 'undefined',
          numerator: 3,
          denominator: 0,
          value: null,
          reason_code: 'zero_baseline',
        },
        membership_change: null,
      },
    };

    expect(Value.Check(SignalRecordSchema, signal)).toBe(true);
    expect(Value.Check(SignalRecordSchema, {
      ...signal,
      lens: { kind: 'upstream_origin', origin: 'future_source_vocabulary' },
    })).toBe(true);
    expect(JSON.stringify(signal)).not.toContain('percent');
  });

  test('rejects AAN-TV judgment vocabulary but ignores quoted registry/source values', () => {
    expect(() => assertNeutralObservationVocabulary({
      capability_contract_sha256: hash('c'),
      declared_handle: 'Trust Research Agent',
      declared_description: 'Computes a reputation score supplied by its operator.',
      lifecycle_status: 'Top Tier Prototype',
      origin: 'trusted_upstream_origin',
      metric: 'queued_message_observations',
    })).not.toThrow();

    expect(() => assertNeutralObservationVocabulary({ heat_index: 42 }))
      .toThrow('Forbidden observation vocabulary');
    expect(() => assertNeutralObservationVocabulary({
      metric: 'agent_trust_rating',
    })).toThrow('Forbidden observation vocabulary');
    expect(() => assertNeutralObservationVocabulary({ composite_signal: 1 }))
      .toThrow('Forbidden observation vocabulary');
    expect(() => assertNeutralObservationVocabulary({ quality_judgment: 1 }))
      .toThrow('Forbidden observation vocabulary');
    expect(() => assertNeutralObservationVocabulary({ quality_judgement: 1 }))
      .toThrow('Forbidden observation vocabulary');
    expect(() => assertNeutralObservationVocabulary({ scores: [] }))
      .toThrow('Forbidden observation vocabulary');
  });

  test('encodes the reviewed family, metric, window, and lens matrix in the schema', () => {
    const signal = measuredSignal();

    expect(Value.Check(SignalRecordSchema, {
      ...signal,
      metric: 'agent_trust_rating',
    })).toBe(false);
    expect(Value.Check(SignalRecordSchema, {
      ...signal,
      family: 'population',
      metric: 'chat_messages',
      window_kind: 'snapshot',
      lens: { kind: 'registry_snapshot' },
    })).toBe(false);
    expect(Value.Check(SignalRecordSchema, {
      ...signal,
      window_kind: 'snapshot',
    })).toBe(false);
    expect(Value.Check(SignalRecordSchema, {
      ...signal,
      lens: { kind: 'registry_snapshot' },
    })).toBe(false);
  });
});
