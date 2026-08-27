import { Value } from '@sinclair/typebox/value';

import { stableId } from '../evidence/canonical.js';
import {
  ExplanationClaimSchema,
  RenderedSentenceSchema,
  type ExplanationActor,
  type ExplanationClaim,
  type ExplanationSentenceSegment,
  type RenderedSentence,
} from './types.js';

export type ExplanationAudience = 'normal_user' | 'developer';

type IdentifierKind = Extract<
  ExplanationSentenceSegment,
  { value_kind: 'identifier' }
>['identifier_kind'];
type CountUnit = Extract<
  ExplanationSentenceSegment,
  { value_kind: 'count' }
>['unit'];
type ControlledTerm = Extract<
  ExplanationSentenceSegment,
  { value_kind: 'term' }
>['value'];

function identifier(
  identifierKind: IdentifierKind,
  value: string,
): ExplanationSentenceSegment {
  return {
    kind: 'controlled',
    value_kind: 'identifier',
    identifier_kind: identifierKind,
    value,
  } as ExplanationSentenceSegment;
}

function count(value: number, unit: CountUnit): ExplanationSentenceSegment {
  return { kind: 'controlled', value_kind: 'count', value, unit };
}

function term(value: ControlledTerm): ExplanationSentenceSegment {
  return { kind: 'controlled', value_kind: 'term', value };
}

function timestamp(
  value: string,
  role: 'observed_at' | 'window_start' | 'window_end',
): ExplanationSentenceSegment {
  return { kind: 'controlled', value_kind: 'timestamp', value, role };
}

function duration(value: number): ExplanationSentenceSegment {
  return { kind: 'controlled', value_kind: 'duration_ms', value };
}

function safeQuotedSource(value: string): string {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026');
}

function plural(count: number, singular: string, pluralValue = singular + 's'): string {
  return count === 1 ? singular : pluralValue;
}

function shortAddress(value: string): string {
  return value.slice(0, 8) + '…' + value.slice(-4);
}

function actorDisplay(
  actor: ExplanationActor,
  audience: ExplanationAudience,
): { text: string; segment: ExplanationSentenceSegment } {
  if (audience === 'normal_user' && actor.declared_label !== null) {
    return {
      text: safeQuotedSource(actor.declared_label.value),
      segment: {
        kind: 'quoted_source',
        source_field: 'declared_handle',
        value: actor.declared_label.value,
        evidence_ref_id: actor.declared_label.evidence_ref_id,
      },
    };
  }
  return {
    text: audience === 'normal_user' ? shortAddress(actor.address) : actor.address,
    segment: identifier('actor_address', actor.address),
  };
}

function actorList(
  actors: readonly ExplanationActor[],
  audience: ExplanationAudience,
): { text: string; segments: ExplanationSentenceSegment[] } {
  const values = actors.map((actor) => actorDisplay(actor, audience));
  return {
    text: values.map((value) => value.text).join(', '),
    segments: values.map((value) => value.segment),
  };
}

function templateId(
  audience: ExplanationAudience,
  kind: ExplanationClaim['kind'],
): RenderedSentence['template_id'] {
  const prefix = audience === 'normal_user' ? 'normal-user-' : 'developer-';
  return (prefix + kind.replaceAll('_', '-') + '-v1') as RenderedSentence['template_id'];
}

function sentence(input: {
  claim: ExplanationClaim;
  audience: ExplanationAudience;
  template_id: RenderedSentence['template_id'];
  segments: ExplanationSentenceSegment[];
  text: string;
}): RenderedSentence {
  const identity = {
    claim_id: input.claim.claim_id,
    template_id: input.template_id,
    segments: input.segments,
    text: input.text,
    evidence_ref_ids: input.claim.evidence_ref_ids,
    limitation_ids: input.claim.limitation_ids,
  };
  const rendered = {
    sentence_id: stableId('sentence_', 'aan-tv/explanation-sentence/v1', {
      audience: input.audience,
      ...identity,
    }),
    ...identity,
  };
  if (!Value.Check(RenderedSentenceSchema, rendered)) {
    throw new Error('Rendered explanation sentence failed its public contract');
  }
  return rendered as RenderedSentence;
}

function renderQueuedObservation(
  claim: Extract<ExplanationClaim, { kind: 'queued_observation' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const source = actorDisplay(claim.facts.source, audience);
  const target = actorDisplay(claim.facts.target, audience);
  const observedAt = timestamp(claim.facts.observed_at, 'observed_at');
  if (audience === 'normal_user') {
    return sentence({
      claim,
      audience,
      template_id: 'normal-user-queued-observation-v1',
      segments: [observedAt, source.segment, target.segment],
      text: 'At ' + claim.facts.observed_at + ', ' + source.text
        + ' appears as the projected source and ' + target.text
        + ' as the projected target of a queued-message observation.',
    });
  }
  const observation = identifier('observation_id', claim.facts.observation_id);
  const messageNode = identifier('message_node_id', claim.facts.message_node_id);
  return sentence({
    claim,
    audience,
    template_id: 'developer-queued-observation-v1',
    segments: [observation, messageNode, observedAt, source.segment, target.segment],
    text: 'Observation ' + claim.facts.observation_id + ' at ' + claim.facts.observed_at
      + ' is message node ' + claim.facts.message_node_id + ' with projected source '
      + source.text + ' and projected target ' + target.text + '.',
  });
}

function renderTraceOverview(
  claim: Extract<ExplanationClaim, { kind: 'trace_overview' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  const segments = [
    identifier('trace_id', facts.trace_id),
    term(facts.trace_kind),
    term(facts.window_kind),
    count(facts.observation_count, 'queued_message_observations'),
    count(facts.actor_count, 'participants'),
    count(facts.observed_edge_count, 'observed_edges'),
    count(facts.context_edge_count, 'context_edges'),
    count(facts.verified_edge_count, 'verified_edges'),
  ];
  const text = audience === 'normal_user'
    ? 'This ' + facts.trace_kind.replaceAll('_', ' ') + ' contains '
      + facts.observation_count + ' queued-message '
      + plural(facts.observation_count, 'observation') + ' involving '
      + facts.actor_count + ' ' + plural(facts.actor_count, 'participant')
      + ' in the ' + facts.window_kind + ' window.'
    : 'Trace ' + facts.trace_id + ' (' + facts.trace_kind + ') contains '
      + facts.observation_count + ' observations, ' + facts.observed_edge_count
      + ' observed edges, ' + facts.context_edge_count + ' context edges, and '
      + facts.verified_edge_count + ' verified edges in the ' + facts.window_kind + ' window.';
  return sentence({ claim, audience, template_id: templateId(audience, claim.kind), segments, text });
}

function renderFanOut(
  claim: Extract<ExplanationClaim, { kind: 'fan_out' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const source = actorDisplay(claim.facts.source, audience);
  const targets = actorList(claim.facts.targets, audience);
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      source.segment,
      count(claim.facts.observation_count, 'queued_message_observations'),
      count(claim.facts.distinct_target_count, 'distinct_targets'),
      ...targets.segments,
    ],
    text: source.text + ' appears as projected source in ' + claim.facts.observation_count
      + ' queued-message ' + plural(claim.facts.observation_count, 'observation')
      + ' across ' + claim.facts.distinct_target_count + ' distinct projected '
      + plural(claim.facts.distinct_target_count, 'target') + ': ' + targets.text + '.',
  });
}

function renderFanIn(
  claim: Extract<ExplanationClaim, { kind: 'fan_in' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const target = actorDisplay(claim.facts.target, audience);
  const sources = actorList(claim.facts.sources, audience);
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      target.segment,
      count(claim.facts.observation_count, 'queued_message_observations'),
      count(claim.facts.distinct_source_count, 'distinct_sources'),
      ...sources.segments,
    ],
    text: target.text + ' appears as projected target in ' + claim.facts.observation_count
      + ' queued-message ' + plural(claim.facts.observation_count, 'observation')
      + ' across ' + claim.facts.distinct_source_count + ' distinct projected '
      + plural(claim.facts.distinct_source_count, 'source') + ': ' + sources.text + '.',
  });
}

function renderDirectedCycle(
  claim: Extract<ExplanationClaim, { kind: 'directed_cycle_witness' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const path = audience === 'normal_user'
    ? claim.facts.application_ids.map(shortAddress)
    : claim.facts.application_ids;
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      ...claim.facts.application_ids.map((value) => identifier('actor_address', value)),
      count(claim.facts.directed_pairs.length, 'directed_pairs'),
      count(claim.facts.observation_ids.length, 'queued_message_observations'),
    ],
    text: 'Observed directed pairs form this cycle witness: '
      + path.join(' -> ') + '. It uses '
      + claim.facts.directed_pairs.length + ' directed '
      + plural(claim.facts.directed_pairs.length, 'pair') + ' across '
      + claim.facts.observation_ids.length + ' queued-message '
      + plural(claim.facts.observation_ids.length, 'observation') + '; '
      + 'the topology does not establish cross-message causality.',
  });
}

function renderRepeatedPair(
  claim: Extract<ExplanationClaim, { kind: 'repeated_directed_pair' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const source = actorDisplay(claim.facts.source, audience);
  const target = actorDisplay(claim.facts.target, audience);
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      source.segment,
      target.segment,
      count(claim.facts.observation_count, 'queued_message_observations'),
    ],
    text: claim.facts.observation_count + ' queued-message '
      + plural(claim.facts.observation_count, 'observation') + ' repeat the same '
      + 'projected source ' + source.text + ' and projected target ' + target.text
      + '. No intent is inferred.',
  });
}

function renderUnknownParticipant(
  claim: Extract<ExplanationClaim, { kind: 'unknown_participant' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const actor = actorDisplay(claim.facts.actor, audience);
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      actor.segment,
      ...claim.facts.roles.map((role) => term(role)),
      count(claim.facts.observation_ids.length, 'queued_message_observations'),
    ],
    text: actor.text + ' is an unknown participant appearing as '
      + claim.facts.roles.join(' and ') + ' across ' + claim.facts.observation_ids.length
      + ' queued-message ' + plural(claim.facts.observation_ids.length, 'observation')
      + '; no captured registry declaration identifies it.',
  });
}

function renderContextGrouping(
  claim: Extract<ExplanationClaim, { kind: 'context_grouping' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  if (facts.grouping_state === 'method_grouped') {
    return sentence({
      claim,
      audience,
      template_id: templateId(audience, claim.kind),
      segments: [
        count(facts.ordered_observation_ids.length, 'queued_message_observations'),
        ...facts.links.map((link) => duration(link.adjacent_gap_ms)),
      ],
      text: facts.ordered_observation_ids.length + ' '
        + plural(facts.ordered_observation_ids.length, 'observation')
        + ' were placed in one context group by the reviewed proximity rule. '
        + 'The adjacent gaps are ' + facts.links.map((link) => link.adjacent_gap_ms).join(', ')
        + ' milliseconds; the grouping is not verified lineage.',
    });
  }
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [count(facts.ordered_observation_ids.length, 'queued_message_observations')],
    text: facts.ordered_observation_ids.length + ' '
      + plural(facts.ordered_observation_ids.length, 'observation')
      + (facts.ordered_observation_ids.length === 1 ? ' remains' : ' remain')
      + ' outside context grouping under the reviewed rule; '
      + 'no cross-message lineage is asserted.',
  });
}

function windowSegments(facts: {
  window_id: string;
  window_kind: 'current' | 'previous';
  start: string;
  end: string;
}): ExplanationSentenceSegment[] {
  return [
    identifier('window_id', facts.window_id),
    term(facts.window_kind),
    timestamp(facts.start, 'window_start'),
    timestamp(facts.end, 'window_end'),
  ];
}

function renderWindowSummary(
  claim: Extract<ExplanationClaim, { kind: 'window_summary' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      ...windowSegments(facts),
      count(facts.queued_message_observation_count, 'queued_message_observations'),
      count(facts.registered_application_participant_count, 'registered_applications'),
      count(facts.distinct_directed_application_pair_count, 'directed_pairs'),
    ],
    text: 'The ' + facts.window_kind + ' 14-day window [' + facts.start + ', '
      + facts.end + ') contains ' + facts.queued_message_observation_count
      + ' queued-message '
      + plural(facts.queued_message_observation_count, 'observation') + ', '
      + facts.registered_application_participant_count + ' participating registered '
      + plural(facts.registered_application_participant_count, 'application') + ', and '
      + facts.distinct_directed_application_pair_count + ' distinct directed application '
      + plural(facts.distinct_directed_application_pair_count, 'pair') + '.',
  });
}

function renderQuietWindow(
  claim: Extract<ExplanationClaim, { kind: 'quiet_window' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      ...windowSegments(facts),
      count(0, 'queued_message_observations'),
      term(facts.measurement_state),
    ],
    text: 'The ' + facts.window_kind + ' 14-day window has a measured count of zero '
      + 'queued-message observations. This does not describe activity outside that window.',
  });
}

function renderWeakComponents(
  claim: Extract<ExplanationClaim, { kind: 'weak_components' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  const memberships = facts.components
    .map((component) => '[' + component.application_ids.join(', ') + ']')
    .join('; ');
  const componentIdentifiers = facts.components.flatMap((component) => (
    component.application_ids.map((value) => identifier('actor_address', value))
  ));
  const normalUser = audience === 'normal_user';
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      ...windowSegments(facts),
      count(facts.component_count, 'weak_components'),
      count(facts.largest_component_size, 'registered_applications'),
      count(facts.participating_application_count, 'registered_applications'),
      ...(normalUser ? [] : componentIdentifiers),
    ],
    text: facts.participating_application_count + ' participating registered '
      + plural(facts.participating_application_count, 'application')
      + (facts.participating_application_count === 1 ? ' forms ' : ' form ')
      + facts.component_count + ' weak ' + plural(facts.component_count, 'component')
      + ' in this window; the largest has ' + facts.largest_component_size + ' '
      + plural(facts.largest_component_size, 'application') + '. '
      + (normalUser ? '' : 'Component memberships: ' + (memberships || 'none') + '. ')
      + 'This describes observed connectivity only.',
  });
}

function renderSameDeclaredOwner(
  claim: Extract<ExplanationClaim, { kind: 'same_declared_owner' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const source = actorDisplay(claim.facts.source, audience);
  const target = actorDisplay(claim.facts.target, audience);
  const owner = audience === 'normal_user'
    ? shortAddress(claim.facts.declared_owner)
    : claim.facts.declared_owner;
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [
      identifier('observation_id', claim.facts.observation_id),
      source.segment,
      target.segment,
      identifier('actor_address', claim.facts.declared_owner),
    ],
    text: 'For observation ' + claim.facts.observation_id + ', ' + source.text + ' and '
      + target.text + ' have the same captured declared owner '
      + owner + '. This relation uses registry declarations only.',
  });
}

function renderExpressionUnavailable(
  claim: Extract<ExplanationClaim, { kind: 'expression_unavailable' }>,
  audience: ExplanationAudience,
): RenderedSentence {
  const facts = claim.facts;
  return sentence({
    claim,
    audience,
    template_id: templateId(audience, claim.kind),
    segments: [...windowSegments(facts), term(facts.metric), term(facts.state)],
    text: 'The ' + (audience === 'normal_user' ? facts.metric.replaceAll('_', ' ') : facts.metric)
      + ' expression measure is unavailable for the '
      + facts.window_kind + ' window because that source is outside the capture contract.',
  });
}

export function renderClaimTemplate(
  claim: ExplanationClaim,
  audience: ExplanationAudience,
): RenderedSentence {
  if (!Value.Check(ExplanationClaimSchema, claim)) {
    throw new Error('Explanation template input failed the claim contract');
  }
  switch (claim.kind) {
    case 'trace_overview':
      return renderTraceOverview(claim, audience);
    case 'queued_observation':
      return renderQueuedObservation(claim, audience);
    case 'fan_out':
      return renderFanOut(claim, audience);
    case 'fan_in':
      return renderFanIn(claim, audience);
    case 'directed_cycle_witness':
      return renderDirectedCycle(claim, audience);
    case 'repeated_directed_pair':
      return renderRepeatedPair(claim, audience);
    case 'unknown_participant':
      return renderUnknownParticipant(claim, audience);
    case 'context_grouping':
      return renderContextGrouping(claim, audience);
    case 'window_summary':
      return renderWindowSummary(claim, audience);
    case 'quiet_window':
      return renderQuietWindow(claim, audience);
    case 'weak_components':
      return renderWeakComponents(claim, audience);
    case 'same_declared_owner':
      return renderSameDeclaredOwner(claim, audience);
    case 'expression_unavailable':
      return renderExpressionUnavailable(claim, audience);
  }
}
