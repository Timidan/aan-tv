import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import {
  ExplanationArtifactSchema,
  ExplanationClaimSchema,
  ExplanationEvidenceSchema,
  ExplanationLimitationSchema,
  RenderedSentenceSchema,
  assertNeutralExplanationVocabulary,
  ExplanationSubjectSchema,
} from '../../../src/explanations/index.js';

const hash = (character: string): string => character.repeat(64);

function quietArtifact() {
  const evidenceRefId = 'evidence_' + hash('a');
  const limitationId = 'limitation_' + hash('b');
  const claimId = 'claim_' + hash('c');
  const sentence = {
    sentence_id: 'sentence_' + hash('d'),
    claim_id: claimId,
    template_id: 'normal-user-quiet-window-v1',
    segments: [{
      kind: 'controlled',
      value_kind: 'count',
      value: 0,
      unit: 'queued_message_observations',
    }],
    text: 'No queued-message observations were captured in this window.',
    evidence_ref_ids: [evidenceRefId],
    limitation_ids: [limitationId],
  };
  const developerSentence = {
    ...sentence,
    sentence_id: 'sentence_' + hash('e'),
    template_id: 'developer-quiet-window-v1',
  };
  return {
    schema_version: 1,
    explanation_method_version: 'explanation-v1',
    method_config_sha256: hash('1'),
    attempt_id: 'attempt-1',
    normalization_input_sha256: hash('2'),
    trace_semantic_sha256: hash('3'),
    observation_semantic_sha256: hash('4'),
    capability_contract_sha256: hash('5'),
    coverage_contract_sha256: hash('6'),
    explanation_input_sha256: hash('7'),
    explanations: [{
      explanation_id: 'explanation_' + hash('8'),
      explanation_sha256: hash('9'),
      subject: {
        kind: 'network_window',
        window_id: 'window_' + hash('0'),
        window_kind: 'current',
        start: '2026-08-13T00:00:00.000Z',
        end: '2026-08-27T00:00:00.000Z',
      },
      evidence_catalog: [{
        evidence_ref_id: evidenceRefId,
        kind: 'capture_window',
        window_id: 'window_' + hash('0'),
        window_kind: 'current',
        start: '2026-08-13T00:00:00.000Z',
        end: '2026-08-27T00:00:00.000Z',
        duration_ms: 1_209_600_000,
        interval_semantics: 'half_open',
      }],
      limitations: [{
        limitation_id: limitationId,
        code: 'quiet_window_not_all_time_inactivity',
        text: 'A measured quiet window is not a claim of all-time inactivity.',
        evidence_ref_ids: [evidenceRefId],
      }],
      claims: [{
        claim_id: claimId,
        claim_sha256: hash('f'),
        kind: 'quiet_window',
        facts: {
          window_id: 'window_' + hash('0'),
          window_kind: 'current',
          start: '2026-08-13T00:00:00.000Z',
          end: '2026-08-27T00:00:00.000Z',
          queued_message_observation_count: 0,
          measurement_state: 'measured_zero',
        },
        evidence_ref_ids: [evidenceRefId],
        limitation_ids: [limitationId],
      }],
      views: {
        normal_user: {
          audience: 'normal_user',
          sections: {
            summary: [sentence],
            timeline: [],
            unknowns: [sentence],
          },
        },
        developer: {
          audience: 'developer',
          sections: {
            summary: [developerSentence],
            graph: [],
            timeline: [],
            technical: [developerSentence],
            unknowns: [developerSentence],
          },
        },
      },
    }],
    semantic_sha256: hash('a'),
  };
}

describe('explanation public contract', () => {
  test('accepts only anchored trace and exact-window subjects', () => {
    const traceSubject = {
      kind: 'trace',
      trace_id: 'cluster_' + hash('1'),
      trace_sha256: hash('2'),
      trace_kind: 'context_cluster',
      window_kind: 'current',
    };
    const windowSubject = {
      kind: 'network_window',
      window_id: 'window_' + hash('3'),
      window_kind: 'previous',
      start: '2026-07-30T00:00:00.000Z',
      end: '2026-08-13T00:00:00.000Z',
    };

    expect(Value.Check(ExplanationSubjectSchema, traceSubject)).toBe(true);
    expect(Value.Check(ExplanationSubjectSchema, windowSubject)).toBe(true);
    expect(Value.Check(ExplanationSubjectSchema, {
      ...traceSubject,
      judgment: 'good',
    })).toBe(false);
    expect(Value.Check(ExplanationSubjectSchema, {
      ...windowSubject,
      window_kind: 'current_vs_previous',
    })).toBe(false);
  });

  test('keeps observation evidence attached to its immutable raw locator', () => {
    const evidence = {
      evidence_ref_id: 'evidence_' + hash('1'),
      kind: 'observation',
      observation_id: 'obs_' + hash('2'),
      observation_fact_sha256: hash('3'),
      window_kind: 'current',
      observed_at: '2026-08-13T00:00:00.000Z',
      raw_locator: {
        attempt_id: 'attempt-1',
        request_id: 'interactions:current:1',
        response_body_sha256: hash('4'),
        json_pointer: '/data/allInteractions/nodes/0',
      },
    };

    expect(Value.Check(ExplanationEvidenceSchema, evidence)).toBe(true);
    expect(Value.Check(ExplanationEvidenceSchema, {
      ...evidence,
      raw_locator: undefined,
    })).toBe(false);
    expect(Value.Check(ExplanationEvidenceSchema, {
      ...evidence,
      kind: 'opinion',
    })).toBe(false);
  });

  test('cannot turn unavailable expression into measured signal evidence', () => {
    const evidence = {
      evidence_ref_id: 'evidence_' + hash('1'),
      kind: 'signal',
      signal_observation_id: 'signal_' + hash('2'),
      signal_sha256: hash('3'),
      family: 'expression',
      metric: 'chat_messages',
      window_kind: 'current',
      state: 'unavailable',
      value: null,
      reason_code: 'expression_source_not_in_capture_contract',
    };

    expect(Value.Check(ExplanationEvidenceSchema, evidence)).toBe(true);
    expect(Value.Check(ExplanationEvidenceSchema, {
      ...evidence,
      family: 'activity',
      state: 'measured',
      value: 0,
      reason_code: null,
    })).toBe(false);
  });

  test('binds reviewed limitation codes to deterministic text', () => {
    const limitation = {
      limitation_id: 'limitation_' + hash('1'),
      code: 'outcome_not_exposed',
      text: 'The captured source does not expose execution outcomes.',
      evidence_ref_ids: ['evidence_' + hash('2')],
    };

    expect(Value.Check(ExplanationLimitationSchema, limitation)).toBe(true);
    expect(Value.Check(ExplanationLimitationSchema, {
      ...limitation,
      text: 'It probably worked.',
    })).toBe(false);
    expect(Value.Check(ExplanationLimitationSchema, {
      ...limitation,
      severity: 'high',
    })).toBe(false);
  });

  test('represents a quiet window as a bounded measured fact, never a judgment', () => {
    const claim = {
      claim_id: 'claim_' + hash('1'),
      claim_sha256: hash('2'),
      kind: 'quiet_window',
      facts: {
        window_id: 'window_' + hash('3'),
        window_kind: 'current',
        start: '2026-08-13T00:00:00.000Z',
        end: '2026-08-27T00:00:00.000Z',
        queued_message_observation_count: 0,
        measurement_state: 'measured_zero',
      },
      evidence_ref_ids: ['evidence_' + hash('4')],
      limitation_ids: ['limitation_' + hash('5')],
    };

    expect(Value.Check(ExplanationClaimSchema, claim)).toBe(true);
    expect(Value.Check(ExplanationClaimSchema, {
      ...claim,
      facts: { ...claim.facts, agent_rating: 'cold' },
    })).toBe(false);
    expect(Value.Check(ExplanationClaimSchema, {
      ...claim,
      evidence_ref_ids: [],
    })).toBe(false);
  });

  test('requires every rendered sentence to remain claim, evidence, and limitation bound', () => {
    const sentence = {
      sentence_id: 'sentence_' + hash('1'),
      claim_id: 'claim_' + hash('2'),
      template_id: 'normal-user-quiet-window-v1',
      segments: [{
        kind: 'controlled',
        value_kind: 'count',
        value: 0,
        unit: 'queued_message_observations',
      }],
      text: 'No queued-message observations were captured in this window.',
      evidence_ref_ids: ['evidence_' + hash('3')],
      limitation_ids: ['limitation_' + hash('4')],
    };

    expect(Value.Check(RenderedSentenceSchema, sentence)).toBe(true);
    expect(Value.Check(RenderedSentenceSchema, {
      ...sentence,
      evidence_ref_ids: [],
    })).toBe(false);
    expect(Value.Check(RenderedSentenceSchema, {
      ...sentence,
      note: 'probably inactive',
    })).toBe(false);
  });

  test('anchors both deterministic views to one strict explanation artifact', () => {
    const artifact = quietArtifact();

    expect(Value.Check(ExplanationArtifactSchema, artifact)).toBe(true);
    expect(Value.Check(ExplanationArtifactSchema, {
      ...artifact,
      trace_semantic_sha256: undefined,
    })).toBe(false);
    expect(Value.Check(ExplanationArtifactSchema, {
      ...artifact,
      composite_rating: 0,
    })).toBe(false);
  });

  test('rejects controlled judgment vocabulary while preserving quoted source text', () => {
    expect(() => assertNeutralExplanationVocabulary(quietArtifact())).not.toThrow();
    expect(() => assertNeutralExplanationVocabulary({ agent_rating: 'warm' }))
      .toThrow('Forbidden explanation vocabulary');
    expect(() => assertNeutralExplanationVocabulary({
      kind: 'quoted_source',
      source_field: 'declared_handle',
      value: 'Trust Score Agent',
      evidence_ref_id: 'evidence_' + hash('1'),
    })).not.toThrow();
    expect(() => assertNeutralExplanationVocabulary({
      declared_label: {
        value: '<script>Trust Score Agent</script>',
        basis: 'captured_registry_declaration',
        evidence_ref_id: 'evidence_' + hash('1'),
      },
    })).not.toThrow();
    expect(() => assertNeutralExplanationVocabulary({
      template_id: 'normal-user-queued-observation-v1',
      text: 'The captured label is "Trust Score Agent".',
      segments: [{
        kind: 'quoted_source',
        source_field: 'declared_handle',
        value: 'Trust Score Agent',
        evidence_ref_id: 'evidence_' + hash('1'),
      }],
    })).not.toThrow();
    expect(() => assertNeutralExplanationVocabulary({
      template_id: 'normal-user-queued-observation-v1',
      text: 'The captured label is "Trust Score Agent" and its rating is high.',
      segments: [{
        kind: 'quoted_source',
        source_field: 'declared_handle',
        value: 'Trust Score Agent',
        evidence_ref_id: 'evidence_' + hash('1'),
      }],
    })).toThrow('Forbidden explanation vocabulary');
  });
});
