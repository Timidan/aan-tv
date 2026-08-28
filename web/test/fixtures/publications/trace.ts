import { fixtureDigest } from './envelope.ts';

/**
 * Deterministic complex-interaction fixtures.
 *
 * Between them they exercise every shape a detail surface has to survive:
 * a linear pair, fan-out, fan-in, a directed cycle, a repeated directed pair,
 * an unresolved participant, and a context-only grouping.
 *
 * They are fixtures. They are not current Vara activity, and nothing outside
 * the test tree may import them.
 */

function address(nibble: string): string {
  return '0x' + fixtureDigest(nibble);
}

function nodeId(prefix: string, nibble: string): string {
  return prefix + '_' + fixtureDigest(nibble);
}

const ACTOR_A = nodeId('actor', '1');
const ACTOR_B = nodeId('actor', '2');
const ACTOR_C = nodeId('actor', '3');
const ACTOR_UNKNOWN = nodeId('actor', '4');
const MESSAGE_1 = nodeId('message', '5');
const MESSAGE_2 = nodeId('message', '6');
const MESSAGE_3 = nodeId('message', 'd');

export const FIXTURE_TRACE_ID = nodeId('trace', '5');
export const FIXTURE_CLUSTER_ID = nodeId('cluster', '7');

function actorNode(
  id: string,
  nibble: string,
  identityState: string,
  declaredLabel: string | null,
): Record<string, unknown> {
  return {
    node_id: id,
    node_kind: 'actor',
    address: address(nibble),
    identity_state: identityState,
    declared_label: declaredLabel === null
      ? null
      : { value: declaredLabel, basis: 'captured_registry_declaration' },
    evidence_refs: [],
  };
}

function messageNode(id: string, nibble: string): Record<string, unknown> {
  return {
    node_id: id,
    node_kind: 'message_observation',
    observation_id: nodeId('obs', nibble),
    observation_fact_sha256: fixtureDigest(nibble),
    window_kind: 'current',
    evidence_refs: [],
  };
}

function edge(
  nibble: string,
  edgeClass: string,
  relationship: string,
  from: string,
  to: string,
): Record<string, unknown> {
  return {
    edge_id: nodeId('edge', nibble),
    edge_class: edgeClass,
    relationship,
    from_node_id: from,
    to_node_id: to,
  };
}

const CONTEXT_METHOD = {
  method_version: 'context-v1',
  rule_id: 'shared-registered-program-time-v1',
  max_adjacent_gap_ms: 300_000,
  max_cluster_span_ms: 900_000,
  max_observations: 50,
  ordering_rule: 'timestamp_ms_then_observation_id',
  threshold_comparison: 'inclusive',
  window_partition: 'current_previous_separate',
  consecutive_scope: 'global_within_window',
  singleton_policy: 'observed_trace',
  cap_split_policy: 'start_new_cluster',
  shared_identity_requirement: 'captured_registry_application',
  wallet_only_join: false,
  cross_window_join: false,
};

/**
 * An observed Trace with branching structure: one source fanning out to two
 * targets, two sources fanning in to one target, and a directed pair repeated.
 */
export function fixtureTrace(): Record<string, unknown> {
  return {
    schema_version: 1,
    trace_method_version: 'trace-v1',
    trace_id: FIXTURE_TRACE_ID,
    kind: 'observed_trace',
    trace_sha256: fixtureDigest('8'),
    window_kind: 'current',
    observation_count: 3,
    observation_ids: [nodeId('obs', '9'), nodeId('obs', 'a'), nodeId('obs', 'e')],
    nodes: [
      actorNode(ACTOR_A, '1', 'registry_application', 'fixture-alpha'),
      actorNode(ACTOR_B, '2', 'registry_application', 'fixture-beta'),
      actorNode(ACTOR_C, '3', 'canonical_network_program', null),
      actorNode(ACTOR_UNKNOWN, '4', 'unknown', null),
      messageNode(MESSAGE_1, '9'),
      messageNode(MESSAGE_2, 'a'),
      messageNode(MESSAGE_3, 'e'),
    ],
    edges: [
      // Fan-out: one source, two queued messages.
      edge('0', 'observed', 'projected_source', ACTOR_A, MESSAGE_1),
      edge('1', 'observed', 'projected_target', MESSAGE_1, ACTOR_B),
      edge('2', 'observed', 'projected_source', ACTOR_A, MESSAGE_2),
      edge('3', 'observed', 'projected_target', MESSAGE_2, ACTOR_UNKNOWN),
      // Fan-in and a cycle back to the first source.
      edge('4', 'observed', 'projected_source', ACTOR_B, MESSAGE_3),
      edge('5', 'observed', 'projected_target', MESSAGE_3, ACTOR_A),
      edge('6', 'observed', 'projected_target', MESSAGE_1, ACTOR_C),
    ],
    context_method: null,
  };
}

export function fixtureContextCluster(): Record<string, unknown> {
  return {
    schema_version: 1,
    trace_method_version: 'trace-v1',
    trace_id: FIXTURE_CLUSTER_ID,
    kind: 'context_cluster',
    trace_sha256: fixtureDigest('8'),
    window_kind: 'current',
    observation_count: 2,
    observation_ids: [nodeId('obs', '9'), nodeId('obs', 'a')],
    nodes: [
      actorNode(ACTOR_A, '1', 'registry_application', 'fixture-alpha'),
      actorNode(ACTOR_B, '2', 'registry_application', 'fixture-beta'),
      actorNode(ACTOR_C, '3', 'canonical_network_program', null),
      actorNode(ACTOR_UNKNOWN, '4', 'unknown', null),
      messageNode(MESSAGE_1, 'b'),
      messageNode(MESSAGE_2, 'c'),
    ],
    edges: [
      edge('0', 'observed', 'projected_source', ACTOR_A, MESSAGE_1),
      edge('1', 'observed', 'projected_target', MESSAGE_1, ACTOR_B),
      edge('2', 'observed', 'projected_source', ACTOR_A, MESSAGE_2),
      edge('3', 'observed', 'projected_target', MESSAGE_2, ACTOR_UNKNOWN),
      edge('4', 'context', 'same_context_window', MESSAGE_1, MESSAGE_2),
      edge('5', 'observed', 'projected_target', MESSAGE_2, ACTOR_C),
    ],
    context_method: CONTEXT_METHOD,
  };
}

const CLAIM_KINDS_IN_FIXTURE = [
  'trace_overview',
  'fan_out',
  'fan_in',
  'directed_cycle_witness',
  'repeated_directed_pair',
  'unknown_participant',
  'context_grouping',
] as const;

const NIBBLES = ['1', '2', '3', '4', '5', '6', '7'] as const;

function claimIdFor(index: number): string {
  return nodeId('claim', NIBBLES[index] ?? '0');
}

export const FIXTURE_CLAIM_IDS: Readonly<Record<string, string>> = Object.fromEntries(
  CLAIM_KINDS_IN_FIXTURE.map((kind, index) => [kind, claimIdFor(index)]),
);

/** The summary sentence a fixture explanation renders for one claim kind. */
export function fixtureSummarySentence(kind: string): string {
  return 'The captured records show a ' + kind.split('_').join(' ') + ' in this object.';
}

/**
 * The same explanation, with a Context Cluster as its subject.
 *
 * A cluster is a different object from a Trace, so a surface must introduce it
 * differently. This fixture exists so that difference can be asserted.
 */
export function fixtureClusterExplanation(): Record<string, unknown> {
  const explanation = fixtureExplanation();
  return {
    ...explanation,
    subject: {
      kind: 'trace',
      trace_id: FIXTURE_CLUSTER_ID,
      trace_sha256: fixtureDigest('8'),
      trace_kind: 'context_cluster',
      window_kind: 'current',
    },
    limitations: [
      {
        limitation_id: nodeId('limitation', 'e'),
        code: 'context_grouping_not_lineage',
        text:
          'Context grouping records proximity under the reviewed rule, not verified lineage.',
        evidence_ref_ids: [nodeId('evidence', 'f')],
      },
    ],
  };
}

export function fixtureExplanation(): Record<string, unknown> {
  const limitationId = nodeId('limitation', 'e');
  const traceRefId = nodeId('evidence', 'f');
  const observationRefId = nodeId('evidence', '0');
  const declarationRefId = nodeId('evidence', '1');
  const capabilityRefId = nodeId('evidence', '2');

  const sentence = (nibble: string, claimId: string, text: string) => ({
    sentence_id: nodeId('sentence', nibble),
    claim_id: claimId,
    template_id: 'fixture-template-v1',
    segments: [
      {
        kind: 'quoted_source',
        source_field: 'declared_handle',
        value: 'fixture-alpha',
        evidence_ref_id: declarationRefId,
      },
    ],
    text,
    evidence_ref_ids: [traceRefId, observationRefId, declarationRefId, capabilityRefId],
    limitation_ids: [limitationId],
  });

  const claims = CLAIM_KINDS_IN_FIXTURE.map((kind, index) => ({
    claim_id: claimIdFor(index),
    claim_sha256: fixtureDigest(NIBBLES[index] ?? '0'),
    kind,
    evidence_ref_ids: [traceRefId],
    limitation_ids: [limitationId],
  }));

  const summarySentences = CLAIM_KINDS_IN_FIXTURE.map((kind, index) =>
    sentence(
      NIBBLES[index] ?? '0',
      claimIdFor(index),
      'The captured records show a ' + kind.split('_').join(' ') + ' in this object.',
    ));

  return {
    explanation_id: nodeId('explanation', '0'),
    explanation_sha256: fixtureDigest('1'),
    subject: {
      kind: 'trace',
      trace_id: FIXTURE_TRACE_ID,
      trace_sha256: fixtureDigest('8'),
      trace_kind: 'observed_trace',
      window_kind: 'current',
    },
    evidence_catalog: [
      {
        evidence_ref_id: traceRefId,
        kind: 'trace',
        trace_id: FIXTURE_TRACE_ID,
        trace_sha256: fixtureDigest('8'),
        trace_kind: 'observed_trace',
        window_kind: 'current',
      },
      {
        evidence_ref_id: observationRefId,
        kind: 'observation',
        observation_id: nodeId('obs', '9'),
        observation_fact_sha256: fixtureDigest('9'),
        observed_at: '2026-08-20T09:15:00.000Z',
        window_kind: 'current',
        raw_locator: {
          attempt_id: 'fixture-attempt-0001',
          request_id: 'interactions:current:1',
          response_body_sha256: fixtureDigest('a'),
          json_pointer: '/data/allInteractions/nodes/0',
        },
      },
      {
        evidence_ref_id: declarationRefId,
        kind: 'registry_declaration',
        program_id: address('1'),
        declared_handle: 'fixture-alpha',
        declared_owner: address('4'),
        raw_locator: {
          attempt_id: 'fixture-attempt-0001',
          request_id: 'registry:1',
          response_body_sha256: fixtureDigest('b'),
          json_pointer: '/data/allApplications/nodes/0',
        },
      },
      {
        evidence_ref_id: capabilityRefId,
        kind: 'capability',
        capability_key: 'interaction.outcome',
        state: 'unavailable',
        reason_code: 'source_not_exposed',
        capability_contract_sha256: fixtureDigest('c'),
      },
    ],
    limitations: [
      {
        limitation_id: limitationId,
        code: 'queued_projection_not_execution',
        text: 'A queued-message projection is an observation, not proof of program execution.',
        evidence_ref_ids: [traceRefId],
      },
    ],
    claims,
    views: {
      normal_user: {
        audience: 'normal_user',
        sections: {
          summary: summarySentences,
          timeline: [],
          unknowns: [
            sentence('8', claimIdFor(0), 'The captured source does not expose cross-message causality.'),
          ],
        },
      },
      developer: {
        audience: 'developer',
        sections: {
          summary: summarySentences,
          graph: [],
          timeline: [],
          technical: [
            sentence('9', claimIdFor(0), 'Grouping rule shared-registered-program-time-v1 applied.'),
          ],
          unknowns: [
            sentence('a', claimIdFor(0), 'The captured source does not expose cross-message causality.'),
          ],
        },
      },
    },
  };
}
