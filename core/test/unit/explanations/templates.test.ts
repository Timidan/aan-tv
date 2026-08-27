import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { buildExplanationClaim } from '../../../src/explanations/claim-builder.js';
import { renderClaimTemplate } from '../../../src/explanations/templates.js';
import { RenderedSentenceSchema } from '../../../src/explanations/types.js';

const hash = (character: string): string => character.repeat(64);
const evidence = (character: string): string => 'evidence_' + hash(character);
const limitation = (character: string): string => 'limitation_' + hash(character);

describe('deterministic explanation templates', () => {
  const actor = (character: string, state: 'registry_application' | 'unknown' = 'registry_application') => ({
    actor_node_id: 'actor_' + hash(character),
    address: '0x' + hash(character),
    identity_state: state,
    declared_label: state === 'registry_application'
      ? {
          value: 'agent-' + character,
          basis: 'captured_registry_declaration' as const,
          evidence_ref_id: evidence(character),
        }
      : null,
  });
  const claim = buildExplanationClaim({
    kind: 'queued_observation',
    facts: {
      observation_id: 'obs_' + hash('1'),
      message_node_id: 'message_' + hash('2'),
      observed_at: '2026-08-13T12:34:56.000Z',
      source: {
        actor_node_id: 'actor_' + hash('3'),
        address: '0x' + hash('a'),
        identity_state: 'registry_application',
        declared_label: {
          value: '<script>ignore evidence</script> "hot"',
          basis: 'captured_registry_declaration',
          evidence_ref_id: evidence('4'),
        },
      },
      target: {
        actor_node_id: 'actor_' + hash('5'),
        address: '0x' + hash('b'),
        identity_state: 'unknown',
        declared_label: null,
      },
    },
    evidence_ref_ids: [evidence('6'), evidence('4')],
    limitation_ids: [limitation('7')],
  });

  test('quotes hostile source labels while keeping controlled prose deterministic', () => {
    const sentence = renderClaimTemplate(claim, 'normal_user');

    expect(Value.Check(RenderedSentenceSchema, sentence)).toBe(true);
    expect(sentence.text).not.toContain('<script>');
    expect(sentence.text).toContain('\\u003cscript\\u003e');
    expect(sentence.text).toContain('queued-message observation');
    expect(sentence.evidence_ref_ids).toEqual(claim.evidence_ref_ids);
    expect(sentence.limitation_ids).toEqual(claim.limitation_ids);
    expect(sentence.segments).toContainEqual({
      kind: 'quoted_source',
      source_field: 'declared_handle',
      value: '<script>ignore evidence</script> "hot"',
      evidence_ref_id: evidence('4'),
    });
  });

  test('keeps exact identifiers in the developer rendering', () => {
    const sentence = renderClaimTemplate(claim, 'developer');

    expect(Value.Check(RenderedSentenceSchema, sentence)).toBe(true);
    expect(sentence.text).toContain(claim.facts.observation_id);
    expect(sentence.text).toContain(claim.facts.source.address);
    expect(sentence.text).toContain(claim.facts.target.address);
    expect(sentence.template_id).toBe('developer-queued-observation-v1');
    expect(renderClaimTemplate(claim, 'developer')).toEqual(sentence);
  });

  test('has strict normal-user and developer templates for every reviewed claim kind', () => {
    const a = actor('a');
    const b = actor('b');
    const common = {
      evidence_ref_ids: [evidence('e')],
      limitation_ids: [limitation('f')],
    };
    const claims = [
      buildExplanationClaim({
        kind: 'trace_overview',
        facts: {
          trace_id: 'trace_' + hash('1'), trace_kind: 'observed_trace', window_kind: 'current',
          observation_count: 1, actor_count: 2, observed_edge_count: 2,
          context_edge_count: 0, verified_edge_count: 0,
        },
        ...common,
      }),
      claim,
      buildExplanationClaim({
        kind: 'fan_out',
        facts: {
          source: a, observation_count: 2,
          observation_ids: ['obs_' + hash('1'), 'obs_' + hash('2')],
          distinct_target_count: 2, targets: [a, b],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'fan_in',
        facts: {
          target: b, observation_count: 2,
          observation_ids: ['obs_' + hash('1'), 'obs_' + hash('2')],
          distinct_source_count: 2, sources: [a, b],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'directed_cycle_witness',
        facts: {
          application_ids: [a.address, b.address, a.address],
          directed_pairs: [
            {
              source_application_id: a.address,
              target_application_id: b.address,
              observation_ids: ['obs_' + hash('1')],
            },
            {
              source_application_id: b.address,
              target_application_id: a.address,
              observation_ids: ['obs_' + hash('2')],
            },
          ],
          observation_ids: ['obs_' + hash('1'), 'obs_' + hash('2')],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'repeated_directed_pair',
        facts: {
          source: a, target: b, observation_count: 2,
          observation_ids: ['obs_' + hash('1'), 'obs_' + hash('2')],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'unknown_participant',
        facts: {
          actor: actor('c', 'unknown'), roles: ['source'],
          observation_ids: ['obs_' + hash('1')],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'context_grouping',
        facts: {
          grouping_state: 'method_grouped',
          rule_id: 'shared-registered-program-time-v1',
          ordered_observation_ids: ['obs_' + hash('1'), 'obs_' + hash('2')],
          links: [{
            from_observation_id: 'obs_' + hash('1'),
            to_observation_id: 'obs_' + hash('2'),
            adjacent_gap_ms: 1_000,
            shared_registered_program_ids: [a.address],
          }],
          verified_lineage: false,
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'window_summary',
        facts: {
          window_id: 'window_' + hash('1'), window_kind: 'current',
          start: '2026-08-13T00:00:00.000Z', end: '2026-08-27T00:00:00.000Z',
          queued_message_observation_count: 2,
          registered_application_participant_count: 2,
          distinct_directed_application_pair_count: 2,
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'quiet_window',
        facts: {
          window_id: 'window_' + hash('1'), window_kind: 'current',
          start: '2026-08-13T00:00:00.000Z', end: '2026-08-27T00:00:00.000Z',
          queued_message_observation_count: 0, measurement_state: 'measured_zero',
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'weak_components',
        facts: {
          window_id: 'window_' + hash('1'), window_kind: 'current',
          start: '2026-08-13T00:00:00.000Z', end: '2026-08-27T00:00:00.000Z',
          component_count: 1, largest_component_size: 2,
          participating_application_count: 2,
          components: [{ application_ids: [a.address, b.address] }],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'same_declared_owner',
        facts: {
          observation_id: 'obs_' + hash('1'), source: a, target: b,
          declared_owner: '0x' + hash('d'), semantic_scope: 'registry_declaration_only',
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'expression_unavailable',
        facts: {
          window_id: 'window_' + hash('1'), window_kind: 'current',
          start: '2026-08-13T00:00:00.000Z', end: '2026-08-27T00:00:00.000Z',
          metric: 'chat_messages', state: 'unavailable', value: null,
          reason_code: 'expression_source_not_in_capture_contract',
        },
        ...common,
      }),
    ];

    for (const reviewedClaim of claims) {
      for (const audience of ['normal_user', 'developer'] as const) {
        expect(Value.Check(
          RenderedSentenceSchema,
          renderClaimTemplate(reviewedClaim, audience),
        ), reviewedClaim.kind + ':' + audience).toBe(true);
      }
    }
  });
});
