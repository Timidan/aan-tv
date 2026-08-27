import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { buildExplanationClaim } from '../../../src/explanations/claim-builder.js';
import { renderExplanationViews } from '../../../src/explanations/render.js';
import {
  DeveloperExplanationViewSchema,
  NormalUserExplanationViewSchema,
} from '../../../src/explanations/types.js';

const hash = (character: string): string => character.repeat(64);
const evidence = (character: string): string => 'evidence_' + hash(character);
const limitation = (character: string): string => 'limitation_' + hash(character);

describe('explanation views', () => {
  test('keeps quiet-window summary and unavailable expression visibly separate', () => {
    const common = {
      evidence_ref_ids: [evidence('1')],
      limitation_ids: [limitation('2')],
    };
    const window = {
      window_id: 'window_' + hash('3'),
      window_kind: 'current' as const,
      start: '2026-08-13T00:00:00.000Z',
      end: '2026-08-27T00:00:00.000Z',
    };
    const claims = [
      buildExplanationClaim({
        kind: 'window_summary',
        facts: {
          ...window,
          queued_message_observation_count: 0,
          registered_application_participant_count: 0,
          distinct_directed_application_pair_count: 0,
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'quiet_window',
        facts: {
          ...window,
          queued_message_observation_count: 0,
          measurement_state: 'measured_zero',
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'weak_components',
        facts: {
          ...window,
          component_count: 0,
          largest_component_size: 0,
          participating_application_count: 0,
          components: [],
        },
        ...common,
      }),
      buildExplanationClaim({
        kind: 'expression_unavailable',
        facts: {
          ...window,
          metric: 'chat_messages',
          state: 'unavailable',
          value: null,
          reason_code: 'expression_source_not_in_capture_contract',
        },
        ...common,
      }),
    ];

    const views = renderExplanationViews({
      subject_kind: 'network_window',
      claims,
    });

    expect(Value.Check(NormalUserExplanationViewSchema, views.normal_user)).toBe(true);
    expect(Value.Check(DeveloperExplanationViewSchema, views.developer)).toBe(true);
    expect(views.normal_user.sections.summary.map((item) => item.claim_id)).toEqual([
      claims[0]!.claim_id,
      claims[1]!.claim_id,
      claims[2]!.claim_id,
    ]);
    expect(views.normal_user.sections.unknowns.map((item) => item.claim_id)).toEqual([
      claims[3]!.claim_id,
    ]);
    expect(views.normal_user.sections.timeline).toEqual([]);
  });
});
