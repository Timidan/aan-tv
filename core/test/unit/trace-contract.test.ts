import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import {
  ContextEdgeSchema,
  ObservedEdgeSchema,
  VerifiedEdgeSchema,
} from '../../src/traces/index.js';

const hash = (character: string): string => character.repeat(64);
const actor = (character: string): string => '0x' + hash(character);

describe('trace edge contracts', () => {
  test('keeps context evidence structurally disjoint from observed and verified edges', () => {
    const leftObservation = 'obs_' + hash('1');
    const rightObservation = 'obs_' + hash('2');
    const raw = (index: number) => ({
      kind: 'raw_interaction_record' as const,
      record: {
        attempt_id: 'fixture',
        request_id: 'interactions:current:1',
        response_body_sha256: hash('3'),
        json_pointer: '/data/allInteractions/nodes/' + index,
      },
    });
    const context = {
      edge_id: 'edge_' + hash('4'),
      edge_class: 'context',
      relationship: 'same_context_window',
      from_node_id: 'message_' + hash('5'),
      to_node_id: 'message_' + hash('6'),
      basis: {
        kind: 'method_rule',
        rule_id: 'shared-registered-program-time-v1',
        max_adjacent_gap_ms: 300_000,
        max_cluster_span_ms: 900_000,
        actual_adjacent_gap_ms: 1_000,
        shared_registered_program_ids: [actor('a')],
        ordering_rule: 'timestamp_ms_then_observation_id',
        threshold_comparison: 'inclusive',
      },
      evidence_refs: [
        raw(0),
        raw(1),
        {
          kind: 'registry_declaration',
          program_id: actor('a'),
          record: {
            attempt_id: 'fixture',
            request_id: 'registry:1',
            response_body_sha256: hash('7'),
            json_pointer: '/data/allApplications/nodes/0',
          },
        },
        {
          kind: 'context_rule',
          rule_id: 'shared-registered-program-time-v1',
          member_observation_ids: [leftObservation, rightObservation],
          shared_registered_program_ids: [actor('a')],
        },
      ],
    };

    expect(Value.Check(ContextEdgeSchema, context)).toBe(true);
    expect(Value.Check(ObservedEdgeSchema, context)).toBe(false);
    expect(Value.Check(VerifiedEdgeSchema, context)).toBe(false);
  });

  test('enforces actor-to-message and message-to-message endpoint directions', () => {
    const observed = {
      edge_id: 'edge_' + hash('1'),
      edge_class: 'observed',
      relationship: 'projected_source',
      from_node_id: 'actor_' + hash('2'),
      to_node_id: 'message_' + hash('3'),
      observation_id: 'obs_' + hash('4'),
      basis: {
        kind: 'source_row_field',
        source_field: 'caller',
        source_event_semantics: 'queued_message_projection',
        capability_key: 'interaction.queued_edge',
      },
      evidence_refs: [{
        kind: 'raw_interaction_record',
        record: {
          attempt_id: 'fixture',
          request_id: 'interactions:current:1',
          response_body_sha256: hash('5'),
          json_pointer: '/data/allInteractions/nodes/0',
        },
      }],
    };
    expect(Value.Check(ObservedEdgeSchema, observed)).toBe(true);
    expect(Value.Check(ObservedEdgeSchema, {
      ...observed,
      to_node_id: 'actor_' + hash('3'),
    })).toBe(false);

    const verified = {
      edge_id: 'edge_' + hash('6'),
      edge_class: 'verified',
      relationship: 'message_lineage',
      from_node_id: 'message_' + hash('7'),
      to_node_id: 'message_' + hash('8'),
      basis: {
        kind: 'explicit_source_field',
        source_field: 'parent_message_id',
        capability_key: 'interaction.causality',
      },
      evidence_refs: [observed.evidence_refs[0], {
        ...observed.evidence_refs[0],
        record: { ...observed.evidence_refs[0]!.record, json_pointer: '/data/allInteractions/nodes/1' },
      }],
    };
    expect(Value.Check(VerifiedEdgeSchema, verified)).toBe(true);
    expect(Value.Check(VerifiedEdgeSchema, {
      ...verified,
      from_node_id: 'actor_' + hash('7'),
    })).toBe(false);
  });
});
