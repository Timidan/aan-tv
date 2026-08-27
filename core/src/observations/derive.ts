import type Database from 'better-sqlite3';
import { Value } from '@sinclair/typebox/value';

import { canonicalJson, compareText, contentSha256, stableId } from '../evidence/canonical.js';
import { openEvidenceWriter } from '../evidence/database.js';
import {
  NormalizationArtifactSchema,
  normalizeAcceptedCapture,
  type NormalizationArtifact,
  type NormalizedObservation,
} from '../evidence/normalize.js';
import {
  IdentitySnapshotSchema,
  openIdentityIndex,
  type IdentityDeclaration,
  type IdentitySnapshot,
} from '../identity/index.js';
import { summarizeActivity, type ActivitySummary } from './activity.js';
import {
  summarizeConnectivity,
  type ConnectivityLens,
} from './connectivity.js';
import { expressionSignalKeys } from './expression.js';
import { compareMomentum } from './momentum.js';
import { summarizePopulation } from './population.js';
import {
  NetworkSnapshotArtifactSchema,
  ObservationArtifactSchema,
  SignalRecordSchema,
  SignalsArtifactSchema,
  assertNeutralObservationVocabulary,
  type ComparisonMeasure,
  type NetworkSnapshotAgent,
  type NetworkSnapshotArtifact,
  type ObservationArtifact,
  type ObservationWindows,
  type SignalRecord,
  type SignalsArtifact,
} from './types.js';
import { assertObservationWindows, observationMethodContractSha256 } from './windows.js';

export interface ObservationDerivationInput {
  database_path: string;
  attempt_id: string;
  cutoff_at: string;
}

export interface ObservationPersistenceReport {
  reused: boolean;
  attempt_id: string;
  observation_input_sha256: string;
  semantic_sha256: string;
  signals_semantic_sha256: string;
  network_snapshot_semantic_sha256: string;
  signal_count: number;
  agent_count: number;
}

export interface ObservationDerivationResult {
  artifact: ObservationArtifact;
  persistence: ObservationPersistenceReport;
}

type SignalFamily = SignalRecord['family'];
type SignalWindowKind = SignalRecord['window_kind'];
type SignalLens = SignalRecord['lens'];
type SignalFilter = SignalRecord['filter'];
type MeasuredSignal = Extract<SignalRecord, { state: 'measured' }>;
type UnavailableSignal = Extract<SignalRecord, { state: 'unavailable' }>;

interface ArtifactAnchors {
  schema_version: 1;
  observation_method_version: 'observation-v1';
  method_config_sha256: string;
  source_id: 'vara-agent-network';
  attempt_id: string;
  evidence_observed_at: string;
  evidence_cutoff_block: number;
  normalization_input_sha256: string;
  identity_input_sha256: string;
  capability_contract_sha256: string;
  coverage_contract_sha256: string;
  observation_input_sha256: string;
  windows: ObservationWindows;
}

interface SignalCoordinates {
  family: SignalFamily;
  metric: string;
  window_kind: SignalWindowKind;
  lens: SignalLens;
}

interface SignalBuildContext {
  observation_input_sha256: string;
  anchor_evidence_refs: string[];
}

interface MeasuredSignalInput extends SignalCoordinates {
  measure: MeasuredSignal['measure'];
  derivation_name: string;
  derivation_version: string;
  candidate_items: string[];
  membership_items: string[];
  filter: SignalFilter;
  exclusions?: Array<{ reason_code: string; count: number }>;
  evidence_refs?: string[];
  reason_codes: string[];
}

interface UnavailableSignalInput extends SignalCoordinates {
  derivation_name: string;
  derivation_version: string;
  candidate_items: string[];
  filter: SignalFilter;
  evidence_refs?: string[];
  reason_codes: string[];
}

const RawLens = { kind: 'raw' } as const;
const RegistryLens = { kind: 'registry_snapshot' } as const;

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareText);
}

function canonicalSetSha256(values: readonly string[]): string {
  return contentSha256(sortedUnique(values));
}

function lensKey(lens: SignalLens): string {
  return canonicalJson(lens);
}

function signalSlot(input: SignalCoordinates): string {
  return canonicalJson({
    family: input.family,
    metric: input.metric,
    window_kind: input.window_kind,
    lens: input.lens,
  });
}

function seriesId(input: SignalCoordinates): string {
  return stableId('series_', 'aan-tv/signal-series/v1', {
    family: input.family,
    metric: input.metric,
    lens: input.lens,
  });
}

function signalObservationId(input: SignalCoordinates, observationInputSha256: string): string {
  return stableId('signal_', 'aan-tv/signal-observation/v1', {
    signal_series_id: seriesId(input),
    window_kind: input.window_kind,
    observation_input_sha256: observationInputSha256,
  });
}

function validateSignal(signal: unknown): SignalRecord {
  if (!Value.Check(SignalRecordSchema, signal)) {
    throw new Error('Derived signal failed its public contract');
  }
  assertNeutralObservationVocabulary(signal);
  return signal as SignalRecord;
}

function measuredSignal(context: SignalBuildContext, input: MeasuredSignalInput): MeasuredSignal {
  const candidateItems = sortedUnique(input.candidate_items);
  const membershipItems = sortedUnique(input.membership_items);
  const withoutHash = {
    signal_series_id: seriesId(input),
    signal_observation_id: signalObservationId(input, context.observation_input_sha256),
    family: input.family,
    metric: input.metric,
    window_kind: input.window_kind,
    lens: input.lens,
    state: 'measured' as const,
    measure: input.measure,
    derivation_rule: { name: input.derivation_name, version: input.derivation_version },
    candidate_set_sha256: canonicalSetSha256(candidateItems),
    membership_set_sha256: canonicalSetSha256(membershipItems),
    filter: input.filter,
    accounting: {
      candidate_count: candidateItems.length,
      included_count: membershipItems.length,
      exclusions: [...(input.exclusions ?? [])]
        .sort((left, right) => compareText(left.reason_code, right.reason_code)),
    },
    evidence_refs: sortedUnique([
      ...context.anchor_evidence_refs,
      ...(input.evidence_refs ?? []),
    ]),
    reason_codes: sortedUnique(input.reason_codes),
  };
  return validateSignal({
    ...withoutHash,
    signal_sha256: contentSha256(withoutHash),
  }) as MeasuredSignal;
}

function unavailableSignal(
  context: SignalBuildContext,
  input: UnavailableSignalInput,
): UnavailableSignal {
  const withoutHash = {
    signal_series_id: seriesId(input),
    signal_observation_id: signalObservationId(input, context.observation_input_sha256),
    family: input.family,
    metric: input.metric,
    window_kind: input.window_kind,
    lens: input.lens,
    state: 'unavailable' as const,
    measure: { kind: 'unavailable' as const, value: null, numerator: null, denominator: null },
    derivation_rule: { name: input.derivation_name, version: input.derivation_version },
    candidate_set_sha256: canonicalSetSha256(input.candidate_items),
    membership_set_sha256: null,
    filter: input.filter,
    accounting: { candidate_count: null, included_count: null, exclusions: [] },
    evidence_refs: sortedUnique([
      ...context.anchor_evidence_refs,
      ...(input.evidence_refs ?? []),
    ]),
    reason_codes: sortedUnique(input.reason_codes),
  };
  return validateSignal({
    ...withoutHash,
    signal_sha256: contentSha256(withoutHash),
  }) as UnavailableSignal;
}

function countMeasure(value: number): MeasuredSignal['measure'] {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Signal count was not a non-negative safe integer');
  }
  return { kind: 'count', value, numerator: value, denominator: null };
}

function ratioMeasure(numerator: number, denominator: number): MeasuredSignal['measure'] {
  if (!Number.isSafeInteger(numerator) || numerator < 0
    || !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error('Signal ratio was not a valid exact rational');
  }
  return {
    kind: 'ratio',
    value: { numerator, denominator },
    numerator,
    denominator,
  };
}

function registryEvidence(declaration: IdentityDeclaration): string {
  return [
    'registry', declaration.program_id, declaration.evidence.request_id,
    declaration.evidence.json_pointer, declaration.evidence.response_body_sha256,
  ].join(':');
}

function observationEvidence(observation: NormalizedObservation): string {
  return [
    'observation', observation.observation_id, observation.observation_fact_sha256,
    observation.evidence.request_id, observation.evidence.json_pointer,
    observation.evidence.response_body_sha256,
  ].join(':');
}

function observationToken(observation: NormalizedObservation): string {
  return observation.observation_id + ':' + observation.observation_fact_sha256;
}

function deduplicateObservations(observations: readonly NormalizedObservation[]): NormalizedObservation[] {
  const unique = new Map<string, NormalizedObservation>();
  for (const observation of observations) {
    const prior = unique.get(observation.observation_id);
    if (prior && canonicalJson(prior) !== canonicalJson(observation)) {
      throw new Error('Conflicting observation representation: ' + observation.observation_id);
    }
    unique.set(observation.observation_id, prior ?? observation);
  }
  return [...unique.values()].sort((left, right) => (
    Number(left.event.timestamp_raw_ms) - Number(right.event.timestamp_raw_ms)
    || compareText(left.observation_id, right.observation_id)
  ));
}

function registryFilter(): SignalFilter {
  return {
    universe: 'captured_registry_applications',
    endpoint_scope: 'registry_declarations',
    origin: null,
    declared_owner_relation: null,
  };
}

function activityFilter(input: {
  origin?: string;
  relation?: 'different' | 'same' | 'not_comparable';
} = {}): SignalFilter {
  return {
    universe: 'normalized_interaction_observations',
    endpoint_scope: 'all_observed_actors',
    origin: input.origin ?? null,
    declared_owner_relation: input.relation ?? null,
  };
}

function connectivityFilter(relation: 'different' | null): SignalFilter {
  return {
    universe: 'registered_application_interactions',
    endpoint_scope: 'registered_applications_only',
    origin: null,
    declared_owner_relation: relation,
  };
}

function pairedFilter(): SignalFilter {
  return {
    universe: 'paired_signal_observations',
    endpoint_scope: null,
    origin: null,
    declared_owner_relation: null,
  };
}

function expressionFilter(): SignalFilter {
  return {
    universe: 'expression_capture_contract',
    endpoint_scope: null,
    origin: null,
    declared_owner_relation: null,
  };
}

function recordMeasured(
  signals: SignalRecord[],
  memberships: Map<string, string[]>,
  context: SignalBuildContext,
  input: MeasuredSignalInput,
): MeasuredSignal {
  const signal = measuredSignal(context, input);
  signals.push(signal);
  memberships.set(signal.signal_observation_id, sortedUnique(input.membership_items));
  return signal;
}

function addPopulationSignals(input: {
  signals: SignalRecord[];
  context: SignalBuildContext;
  identity: IdentitySnapshot;
  normalization: NormalizationArtifact;
  memberships: Map<string, string[]>;
}): void {
  const summary = summarizePopulation(input.identity, input.normalization.windows);
  const declarations = [...input.identity.declarations]
    .sort((left, right) => compareText(left.program_id, right.program_id));
  const programIds = declarations.map((declaration) => declaration.program_id);
  const evidence = declarations.map(registryEvidence);
  const add = (item: MeasuredSignalInput) => recordMeasured(
    input.signals, input.memberships, input.context, item,
  );

  add({
    family: 'population', metric: 'registered_applications', window_kind: 'snapshot',
    lens: RegistryLens, measure: countMeasure(summary.registered_applications),
    derivation_name: 'registry-application-count', derivation_version: 'population-v1',
    candidate_items: programIds, membership_items: programIds, filter: registryFilter(),
    evidence_refs: evidence, reason_codes: ['complete_registry_snapshot'],
  });
  const owners = sortedUnique(declarations.map((item) => item.declared_profile.declared_owner));
  add({
    family: 'population', metric: 'distinct_declared_owners', window_kind: 'snapshot',
    lens: RegistryLens, measure: countMeasure(summary.distinct_declared_owners),
    derivation_name: 'declared-owner-distinct-count', derivation_version: 'population-v1',
    candidate_items: programIds, membership_items: owners, filter: registryFilter(),
    evidence_refs: evidence, reason_codes: ['complete_registry_snapshot'],
  });
  add({
    family: 'population', metric: 'maximum_declared_owner_group_applications',
    window_kind: 'snapshot', lens: RegistryLens,
    measure: countMeasure(summary.maximum_declared_owner_group_applications),
    derivation_name: 'declared-owner-maximum-group', derivation_version: 'population-v1',
    candidate_items: programIds,
    membership_items: declarations.map((item) => (
      item.declared_profile.declared_owner + ':' + item.program_id
    )),
    filter: registryFilter(), evidence_refs: evidence,
    reason_codes: ['complete_registry_snapshot'],
  });
  if (summary.maximum_owner_group_share.denominator > 0) {
    add({
      family: 'population', metric: 'maximum_declared_owner_group_share',
      window_kind: 'snapshot', lens: RegistryLens,
      measure: ratioMeasure(
        summary.maximum_owner_group_share.numerator,
        summary.maximum_owner_group_share.denominator,
      ),
      derivation_name: 'declared-owner-maximum-group-share',
      derivation_version: 'population-v1', candidate_items: programIds,
      membership_items: programIds, filter: registryFilter(), evidence_refs: evidence,
      reason_codes: ['complete_registry_snapshot'],
    });
  } else {
    input.signals.push(unavailableSignal(input.context, {
      family: 'population', metric: 'maximum_declared_owner_group_share',
      window_kind: 'snapshot', lens: RegistryLens,
      derivation_name: 'declared-owner-maximum-group-share',
      derivation_version: 'population-v1', candidate_items: programIds,
      filter: registryFilter(), evidence_refs: evidence,
      reason_codes: ['zero_registered_application_denominator'],
    }));
  }
  for (const lifecycle of summary.lifecycle_counts) {
    const members = declarations
      .filter((item) => item.registry_state.lifecycle_status === lifecycle.lifecycle_status)
      .map((item) => item.program_id);
    add({
      family: 'population', metric: 'lifecycle_applications', window_kind: 'snapshot',
      lens: { kind: 'registry_lifecycle', lifecycle_status: lifecycle.lifecycle_status },
      measure: countMeasure(lifecycle.applications),
      derivation_name: 'registry-lifecycle-count', derivation_version: 'population-v1',
      candidate_items: programIds, membership_items: members, filter: registryFilter(),
      evidence_refs: evidence, reason_codes: ['current_registry_lifecycle_declaration'],
    });
  }
  for (const windowKind of ['current', 'previous'] as const) {
    const window = input.normalization.windows[windowKind];
    const start = Date.parse(window.start);
    const end = Date.parse(window.end);
    const members = declarations.filter((item) => {
      const registeredAt = Number(item.registry_state.registered_at);
      return registeredAt >= start && registeredAt < end;
    }).map((item) => item.program_id);
    add({
      family: 'population', metric: 'registrations_with_registered_at_in_window',
      window_kind: windowKind, lens: RegistryLens,
      measure: countMeasure(summary.registrations_in_window[windowKind]),
      derivation_name: 'captured-registration-time-window-count',
      derivation_version: 'population-v1', candidate_items: programIds,
      membership_items: members, filter: registryFilter(), evidence_refs: evidence,
      reason_codes: members.length === 0
        ? ['complete_registry_snapshot_no_matching_registration_timestamps']
        : ['complete_registry_snapshot'],
    });
  }
  for (const spec of [
    ['population_at_previous_cutoff', 'previous'],
    ['lifecycle_distribution_at_previous_cutoff', 'previous'],
    ['lifecycle_transition_observations', 'current_vs_previous'],
    ['net_registry_change', 'current_vs_previous'],
  ] as const) {
    input.signals.push(unavailableSignal(input.context, {
      family: 'population', metric: spec[0], window_kind: spec[1], lens: RegistryLens,
      derivation_name: 'historical-registry-comparison', derivation_version: 'population-v1',
      candidate_items: programIds, filter: registryFilter(), evidence_refs: evidence,
      reason_codes: ['historical_registry_snapshot_not_captured'],
    }));
  }
}

function activityReason(summary: ActivitySummary): string[] {
  return summary.queued_message_observations === 0
    ? ['complete_interaction_window_no_observations']
    : ['complete_interaction_window'];
}

function addActivitySignals(input: {
  signals: SignalRecord[];
  context: SignalBuildContext;
  identity: IdentitySnapshot;
  observations: NormalizedObservation[];
  memberships: Map<string, string[]>;
}): void {
  const observedOrigins = sortedUnique([
    ...input.observations.map((observation) => observation.origin.value),
    'program_initiated',
    'wallet_initiated',
  ]);
  for (const windowKind of ['current', 'previous'] as const) {
    const summary = summarizeActivity(input.observations, windowKind);
    const observations = input.observations.filter((item) => item.window_kind === windowKind);
    const candidates = observations.map(observationToken);
    const evidence = observations.map(observationEvidence);
    const reasonCodes = activityReason(summary);
    const add = (item: MeasuredSignalInput) => recordMeasured(
      input.signals, input.memberships, input.context, item,
    );

    add({
      family: 'activity', metric: 'queued_message_observations', window_kind: windowKind,
      lens: RawLens, measure: countMeasure(summary.queued_message_observations),
      derivation_name: 'queued-message-count', derivation_version: 'activity-v1',
      candidate_items: candidates, membership_items: summary.observation_ids,
      filter: activityFilter(), evidence_refs: evidence, reason_codes: reasonCodes,
    });
    add({
      family: 'activity', metric: 'distinct_actor_callers', window_kind: windowKind,
      lens: RawLens, measure: countMeasure(summary.distinct_actor_callers.length),
      derivation_name: 'distinct-observed-callers', derivation_version: 'activity-v1',
      candidate_items: candidates, membership_items: summary.distinct_actor_callers,
      filter: activityFilter(), evidence_refs: evidence, reason_codes: reasonCodes,
    });
    add({
      family: 'activity', metric: 'distinct_actor_callees', window_kind: windowKind,
      lens: RawLens, measure: countMeasure(summary.distinct_actor_callees.length),
      derivation_name: 'distinct-observed-callees', derivation_version: 'activity-v1',
      candidate_items: candidates, membership_items: summary.distinct_actor_callees,
      filter: activityFilter(), evidence_refs: evidence, reason_codes: reasonCodes,
    });
    const participants = sortedUnique([
      ...summary.distinct_actor_callers,
      ...summary.distinct_actor_callees,
    ]);
    add({
      family: 'activity', metric: 'distinct_actor_participants', window_kind: windowKind,
      lens: RawLens, measure: countMeasure(participants.length),
      derivation_name: 'distinct-observed-participants', derivation_version: 'activity-v1',
      candidate_items: candidates, membership_items: participants,
      filter: activityFilter(), evidence_refs: evidence, reason_codes: reasonCodes,
    });
    const registered = summary.registered_application_participants;
    add({
      family: 'activity', metric: 'registered_application_participants',
      window_kind: windowKind, lens: RawLens, measure: countMeasure(registered.length),
      derivation_name: 'registered-application-participants',
      derivation_version: 'activity-v1', candidate_items: candidates,
      membership_items: registered, filter: activityFilter(),
      evidence_refs: evidence, reason_codes: reasonCodes,
    });
    if (input.identity.declarations.length > 0) {
      add({
        family: 'activity', metric: 'registered_application_participation_share',
        window_kind: windowKind, lens: RawLens,
        measure: ratioMeasure(registered.length, input.identity.declarations.length),
        derivation_name: 'registered-application-participation-share',
        derivation_version: 'activity-v1',
        candidate_items: input.identity.declarations.map((item) => item.program_id),
        membership_items: registered, filter: activityFilter(),
        evidence_refs: evidence, reason_codes: reasonCodes,
      });
    } else {
      input.signals.push(unavailableSignal(input.context, {
        family: 'activity', metric: 'registered_application_participation_share',
        window_kind: windowKind, lens: RawLens,
        derivation_name: 'registered-application-participation-share',
        derivation_version: 'activity-v1', candidate_items: [],
        filter: activityFilter(), evidence_refs: evidence,
        reason_codes: ['zero_registered_application_denominator'],
      }));
    }
    const origins = new Map(summary.origin_groups.map((group) => [group.origin, group]));
    for (const origin of observedOrigins) {
      const members = origins.get(origin)?.observation_ids ?? [];
      add({
        family: 'activity', metric: 'queued_message_observations', window_kind: windowKind,
        lens: { kind: 'upstream_origin', origin }, measure: countMeasure(members.length),
        derivation_name: 'queued-message-origin-count', derivation_version: 'activity-v1',
        candidate_items: candidates, membership_items: members,
        filter: activityFilter({ origin }), evidence_refs: evidence,
        reason_codes: members.length === 0
          ? ['complete_interaction_window_no_matching_origin']
          : ['complete_interaction_window'],
      });
    }
    const relations = new Map(summary.owner_relation_groups.map((group) => [group.relation, group]));
    for (const relation of ['different', 'not_comparable', 'same'] as const) {
      const members = relations.get(relation)?.observation_ids ?? [];
      add({
        family: 'activity', metric: 'queued_message_observations', window_kind: windowKind,
        lens: { kind: 'declared_owner_relation', relation },
        measure: countMeasure(members.length),
        derivation_name: 'queued-message-owner-relation-count',
        derivation_version: 'activity-v1', candidate_items: candidates,
        membership_items: members, filter: activityFilter({ relation }),
        evidence_refs: evidence, reason_codes: members.length === 0
          ? ['complete_interaction_window_no_matching_owner_relation']
          : ['complete_interaction_window'],
      });
    }
    for (const excluded of [
      ['source_suppressed_self_calls', 'self_call_suppressed'],
      ['source_excluded_outside_registered_scope', 'outside_registered_application_scope'],
      ['source_dual_role_origin_reclassification', 'dual_role_origin_classification'],
    ] as const) {
      input.signals.push(unavailableSignal(input.context, {
        family: 'activity', metric: excluded[0], window_kind: windowKind, lens: RawLens,
        derivation_name: 'upstream-coverage-exclusion', derivation_version: 'activity-v1',
        candidate_items: candidates, filter: activityFilter(), evidence_refs: evidence,
        reason_codes: [excluded[1]],
      }));
    }
  }
}

function connectivityMembership(lens: ConnectivityLens, metric: string): string[] {
  switch (metric) {
    case 'qualifying_registered_application_observations':
      return lens.qualifying_observation_ids;
    case 'distinct_directed_application_pairs':
      return lens.directed_pairs.map((pair) => pair.caller_program_id + '->' + pair.callee_program_id);
    case 'distinct_undirected_application_pairs':
      return lens.undirected_pairs.map((pair) => pair.application_ids.join('<->'));
    case 'participating_registered_applications':
      return lens.participating_application_ids;
    case 'weak_component_count':
      return lens.weak_components.map((component) => component.application_ids.join('|'));
    case 'largest_weak_component_size': {
      const largest = Math.max(0, ...lens.weak_components.map(
        (component) => component.application_ids.length,
      ));
      return lens.weak_components
        .filter((component) => component.application_ids.length === largest && largest > 0)
        .sort((left, right) => compareText(
          left.application_ids.join('|'),
          right.application_ids.join('|'),
        ))[0]?.application_ids ?? [];
    }
    case 'largest_component_share':
      return lens.participating_application_ids;
    default:
      throw new Error('Unknown connectivity metric: ' + metric);
  }
}

function addConnectivitySignals(input: {
  signals: SignalRecord[];
  context: SignalBuildContext;
  observations: NormalizedObservation[];
  memberships: Map<string, string[]>;
}): void {
  for (const windowKind of ['current', 'previous'] as const) {
    const summary = summarizeConnectivity(input.observations, windowKind);
    const observations = input.observations.filter((item) => item.window_kind === windowKind);
    const candidates = observations.map(observationToken);
    const evidence = observations.map(observationEvidence);
    for (const spec of [
      { lens: RawLens, value: summary.raw, relation: null },
      {
        lens: { kind: 'different_declared_owner' } as const,
        value: summary.different_declared_owner,
        relation: 'different' as const,
      },
    ]) {
      const excludedEndpointCount = Math.max(
        0,
        observations.length - summary.raw.qualifying_observation_count,
      );
      const sameOwnerCount = spec.relation === 'different'
        ? summary.different_declared_owner.excluded_same_owner_observation_ids.length
        : 0;
      const exclusions = [
        ...(excludedEndpointCount > 0
          ? [{ reason_code: 'endpoint_not_two_registered_applications', count: excludedEndpointCount }]
          : []),
        ...(sameOwnerCount > 0
          ? [{ reason_code: 'same_declared_owner', count: sameOwnerCount }]
          : []),
      ];
      const metrics: Array<[string, number]> = [
        ['qualifying_registered_application_observations', spec.value.qualifying_observation_count],
        ['distinct_directed_application_pairs', spec.value.distinct_directed_pair_count],
        ['distinct_undirected_application_pairs', spec.value.distinct_undirected_pair_count],
        ['participating_registered_applications', spec.value.participating_application_count],
        ['weak_component_count', spec.value.weak_component_count],
        ['largest_weak_component_size', spec.value.largest_weak_component_size],
      ];
      for (const [metric, value] of metrics) {
        recordMeasured(input.signals, input.memberships, input.context, {
          family: 'connectivity', metric, window_kind: windowKind,
          lens: spec.lens, measure: countMeasure(value),
          derivation_name: 'registered-application-topology',
          derivation_version: 'connectivity-v1', candidate_items: candidates,
          membership_items: connectivityMembership(spec.value, metric),
          filter: connectivityFilter(spec.relation), exclusions, evidence_refs: evidence,
          reason_codes: spec.value.qualifying_observation_count === 0
            ? ['complete_interaction_window_no_qualifying_application_pairs']
            : ['complete_interaction_window'],
        });
      }
      if (spec.value.largest_component_share.denominator > 0) {
        recordMeasured(input.signals, input.memberships, input.context, {
          family: 'connectivity', metric: 'largest_component_share',
          window_kind: windowKind, lens: spec.lens,
          measure: ratioMeasure(
            spec.value.largest_component_share.numerator,
            spec.value.largest_component_share.denominator,
          ),
          derivation_name: 'largest-component-participant-share',
          derivation_version: 'connectivity-v1', candidate_items: candidates,
          membership_items: connectivityMembership(spec.value, 'largest_component_share'),
          filter: connectivityFilter(spec.relation), exclusions, evidence_refs: evidence,
          reason_codes: ['complete_interaction_window'],
        });
      } else {
        input.signals.push(unavailableSignal(input.context, {
          family: 'connectivity', metric: 'largest_component_share',
          window_kind: windowKind, lens: spec.lens,
          derivation_name: 'largest-component-participant-share',
          derivation_version: 'connectivity-v1', candidate_items: candidates,
          filter: connectivityFilter(spec.relation), evidence_refs: evidence,
          reason_codes: ['zero_participating_application_denominator'],
        }));
      }
    }
  }
}

function addExpressionSignals(signals: SignalRecord[], context: SignalBuildContext): void {
  for (const windowKind of ['current', 'previous'] as const) {
    for (const metric of expressionSignalKeys) {
      signals.push(unavailableSignal(context, {
        family: 'expression', metric, window_kind: windowKind, lens: RawLens,
        derivation_name: 'expression-source-contract', derivation_version: 'expression-v1',
        candidate_items: ['expected-expression-source:' + metric + ':' + windowKind],
        filter: expressionFilter(),
        reason_codes: ['expression_source_not_in_capture_contract'],
      }));
    }
  }
}

function signalLookup(signals: SignalRecord[]): Map<string, SignalRecord> {
  return new Map(signals.map((signal) => [signalSlot(signal), signal]));
}

function matchingSignal(lookup: Map<string, SignalRecord>, input: SignalCoordinates): SignalRecord {
  const signal = lookup.get(signalSlot(input));
  if (!signal) throw new Error('Momentum input signal was missing: ' + signalSlot(input));
  return signal;
}

function setChange(current: readonly string[], previous: readonly string[]) {
  const currentSet = new Set(current);
  const previousSet = new Set(previous);
  return {
    entered: [...currentSet].filter((value) => !previousSet.has(value)).length,
    retained: [...currentSet].filter((value) => previousSet.has(value)).length,
    exited: [...previousSet].filter((value) => !currentSet.has(value)).length,
  };
}

function addMeasuredMomentum(input: {
  signals: SignalRecord[];
  context: SignalBuildContext;
  lookup: Map<string, SignalRecord>;
  memberships: Map<string, string[]>;
  family: Exclude<SignalFamily, 'momentum'>;
  metric: string;
  lens: SignalLens;
  momentum_metric: string;
}): void {
  const current = matchingSignal(input.lookup, {
    family: input.family, metric: input.metric, window_kind: 'current', lens: input.lens,
  });
  const previous = matchingSignal(input.lookup, {
    family: input.family, metric: input.metric, window_kind: 'previous', lens: input.lens,
  });
  if (current.state !== 'measured' || previous.state !== 'measured'
    || current.measure.kind !== 'count' || previous.measure.kind !== 'count') {
    input.signals.push(unavailableSignal(input.context, {
      family: 'momentum', metric: input.momentum_metric,
      window_kind: 'current_vs_previous', lens: input.lens,
      derivation_name: 'paired-window-count-comparison', derivation_version: 'momentum-v1',
      candidate_items: [current.signal_observation_id, previous.signal_observation_id],
      filter: pairedFilter(),
      evidence_refs: [
        'signal:' + current.signal_observation_id,
        'signal:' + previous.signal_observation_id,
      ],
      reason_codes: ['paired_signal_unavailable'],
    }));
    return;
  }
  const comparison = compareMomentum(current.measure.value, previous.measure.value);
  const currentMembers = input.memberships.get(current.signal_observation_id) ?? [];
  const previousMembers = input.memberships.get(previous.signal_observation_id) ?? [];
  const membershipItems = sortedUnique([...currentMembers, ...previousMembers]);
  const measure: ComparisonMeasure = {
    kind: 'comparison',
    current_signal_observation_id: current.signal_observation_id,
    previous_signal_observation_id: previous.signal_observation_id,
    current_membership_set_sha256: current.membership_set_sha256,
    previous_membership_set_sha256: previous.membership_set_sha256,
    current: comparison.current,
    previous: comparison.previous,
    absolute_delta: comparison.absolute_delta,
    comparison_kind: comparison.comparison_kind,
    relative_delta: comparison.relative_delta,
    membership_change: setChange(currentMembers, previousMembers),
  };
  recordMeasured(input.signals, input.memberships, input.context, {
    family: 'momentum', metric: input.momentum_metric,
    window_kind: 'current_vs_previous', lens: input.lens, measure,
    derivation_name: 'paired-window-count-comparison', derivation_version: 'momentum-v1',
    candidate_items: [
      current.signal_observation_id + ':' + current.signal_sha256,
      previous.signal_observation_id + ':' + previous.signal_sha256,
    ],
    membership_items: membershipItems, filter: pairedFilter(),
    evidence_refs: [
      'signal:' + current.signal_observation_id,
      'signal:' + previous.signal_observation_id,
    ],
    reason_codes: comparison.relative_delta.state === 'undefined'
      ? ['zero_baseline']
      : ['complete_paired_windows'],
  });
}

function addMomentumSignals(input: {
  signals: SignalRecord[];
  context: SignalBuildContext;
  memberships: Map<string, string[]>;
}): void {
  const lookup = signalLookup(input.signals);
  for (const comparison of [
    {
      family: 'population' as const,
      metric: 'registrations_with_registered_at_in_window',
      lens: RegistryLens,
      momentum_metric: 'registrations_with_registered_at_in_window_change',
    },
    {
      family: 'activity' as const,
      metric: 'queued_message_observations', lens: RawLens,
      momentum_metric: 'queued_message_observations_change',
    },
    {
      family: 'activity' as const,
      metric: 'registered_application_participants', lens: RawLens,
      momentum_metric: 'registered_application_participants_change',
    },
    {
      family: 'connectivity' as const,
      metric: 'distinct_directed_application_pairs', lens: RawLens,
      momentum_metric: 'distinct_directed_application_pairs_change',
    },
    {
      family: 'connectivity' as const,
      metric: 'distinct_undirected_application_pairs', lens: RawLens,
      momentum_metric: 'distinct_undirected_application_pairs_change',
    },
    {
      family: 'connectivity' as const,
      metric: 'distinct_directed_application_pairs',
      lens: { kind: 'different_declared_owner' } as const,
      momentum_metric: 'different_declared_owner_directed_pairs_change',
    },
    {
      family: 'connectivity' as const,
      metric: 'distinct_undirected_application_pairs',
      lens: { kind: 'different_declared_owner' } as const,
      momentum_metric: 'different_declared_owner_undirected_pairs_change',
    },
  ]) {
    addMeasuredMomentum({ ...input, lookup, ...comparison });
  }
  const observedOrigins = sortedUnique(input.signals.flatMap((signal) => (
    signal.family === 'activity'
      && signal.metric === 'queued_message_observations'
      && signal.lens.kind === 'upstream_origin'
      ? [signal.lens.origin]
      : []
  )));
  for (const origin of observedOrigins) {
    addMeasuredMomentum({
      ...input,
      lookup,
      family: 'activity',
      metric: 'queued_message_observations',
      lens: { kind: 'upstream_origin', origin },
      momentum_metric: 'queued_message_observations_change',
    });
  }
  for (const metric of ['registered_applications_change', 'lifecycle_applications_change']) {
    input.signals.push(unavailableSignal(input.context, {
      family: 'momentum', metric, window_kind: 'current_vs_previous', lens: RegistryLens,
      derivation_name: 'historical-registry-comparison', derivation_version: 'momentum-v1',
      candidate_items: ['historical-registry-snapshot'], filter: pairedFilter(),
      reason_codes: ['historical_registry_snapshot_not_captured'],
    }));
  }
  for (const metric of expressionSignalKeys) {
    const current = matchingSignal(lookup, {
      family: 'expression', metric, window_kind: 'current', lens: RawLens,
    });
    const previous = matchingSignal(lookup, {
      family: 'expression', metric, window_kind: 'previous', lens: RawLens,
    });
    input.signals.push(unavailableSignal(input.context, {
      family: 'momentum', metric: metric + '_change',
      window_kind: 'current_vs_previous', lens: RawLens,
      derivation_name: 'paired-expression-comparison', derivation_version: 'momentum-v1',
      candidate_items: [current.signal_observation_id, previous.signal_observation_id],
      filter: pairedFilter(),
      evidence_refs: [
        'signal:' + current.signal_observation_id,
        'signal:' + previous.signal_observation_id,
      ],
      reason_codes: ['expression_source_not_in_capture_contract'],
    }));
  }
}

function buildSignals(input: {
  anchors: ArtifactAnchors;
  normalization: NormalizationArtifact;
  identity: IdentitySnapshot;
}): SignalsArtifact {
  const context: SignalBuildContext = {
    observation_input_sha256: input.anchors.observation_input_sha256,
    anchor_evidence_refs: [
      'method:' + input.anchors.method_config_sha256,
      'normalization:' + input.anchors.normalization_input_sha256,
      'identity:' + input.anchors.identity_input_sha256,
      'capability-contract:' + input.anchors.capability_contract_sha256,
      'coverage-contract:' + input.anchors.coverage_contract_sha256,
    ],
  };
  const signals: SignalRecord[] = [];
  const memberships = new Map<string, string[]>();
  const observations = deduplicateObservations(input.normalization.observations);
  addPopulationSignals({
    signals, context, identity: input.identity, normalization: input.normalization, memberships,
  });
  addActivitySignals({
    signals, context, identity: input.identity, observations, memberships,
  });
  addConnectivitySignals({ signals, context, observations, memberships });
  addExpressionSignals(signals, context);
  addMomentumSignals({ signals, context, memberships });
  signals.sort((left, right) => compareText(
    left.signal_observation_id,
    right.signal_observation_id,
  ));
  const slots = new Set<string>();
  for (const signal of signals) {
    const slot = signalSlot(signal);
    if (slots.has(slot)) throw new Error('Duplicate signal slot: ' + slot);
    slots.add(slot);
  }
  const withoutHash = { ...input.anchors, artifact_kind: 'signals' as const, signals };
  const artifact: SignalsArtifact = {
    ...withoutHash,
    semantic_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(SignalsArtifactSchema, artifact)) {
    throw new Error('Signals artifact failed its public contract');
  }
  assertNeutralObservationVocabulary(artifact);
  return artifact;
}

function differentDeclaredOwner(observation: NormalizedObservation): boolean {
  return observation.caller.state === 'registry_application'
    && observation.callee.state === 'registry_application'
    && observation.caller.declaration.declared_owner
      !== observation.callee.declaration.declared_owner;
}

function agentWindow(
  declaration: IdentityDeclaration,
  observations: NormalizedObservation[],
  windowKind: 'current',
): NetworkSnapshotAgent['current'];
function agentWindow(
  declaration: IdentityDeclaration,
  observations: NormalizedObservation[],
  windowKind: 'previous',
): NetworkSnapshotAgent['previous'];
function agentWindow(
  declaration: IdentityDeclaration,
  observations: NormalizedObservation[],
  windowKind: 'current' | 'previous',
): NetworkSnapshotAgent['current'] | NetworkSnapshotAgent['previous'] {
  const selected = observations.filter((observation) => (
    observation.window_kind === windowKind
    && (
      observation.caller.canonical_address === declaration.program_id
      || observation.callee.canonical_address === declaration.program_id
    )
  ));
  const outgoing = selected.filter(
    (observation) => observation.caller.canonical_address === declaration.program_id,
  );
  const incoming = selected.filter(
    (observation) => observation.callee.canonical_address === declaration.program_id,
  );
  const counterparts = new Set<string>();
  for (const observation of selected) {
    if (observation.caller.canonical_address === declaration.program_id
      && observation.callee.state === 'registry_application') {
      counterparts.add(observation.callee.declaration.program_id);
    }
    if (observation.callee.canonical_address === declaration.program_id
      && observation.caller.state === 'registry_application') {
      counterparts.add(observation.caller.declaration.program_id);
    }
  }
  return {
    window_kind: windowKind,
    outgoing_queued_observations: outgoing.length,
    incoming_queued_observations: incoming.length,
    incident_observations: selected.length,
    distinct_registered_application_counterparts: counterparts.size,
    different_declared_owner_observations: selected.filter(differentDeclaredOwner).length,
    observation_ids: selected.map((item) => item.observation_id).sort(compareText),
  } as NetworkSnapshotAgent['current'] | NetworkSnapshotAgent['previous'];
}

function buildAgents(
  identity: IdentitySnapshot,
  observations: NormalizedObservation[],
): NetworkSnapshotAgent[] {
  return [...identity.declarations]
    .sort((left, right) => compareText(left.program_id, right.program_id))
    .map((declaration) => {
      const current = agentWindow(declaration, observations, 'current');
      const previous = agentWindow(declaration, observations, 'previous');
      const incidentIds = new Set([...current.observation_ids, ...previous.observation_ids]);
      const latest = observations
        .filter((item) => incidentIds.has(item.observation_id))
        .sort((left, right) => (
          Number(right.event.timestamp_raw_ms) - Number(left.event.timestamp_raw_ms)
          || compareText(right.observation_id, left.observation_id)
        ))[0];
      return {
        program_id: declaration.program_id,
        declared_handle: declaration.declared_profile.handle,
        declared_owner: declaration.declared_profile.declared_owner,
        lifecycle_status: declaration.registry_state.lifecycle_status,
        declaration_evidence_ref: registryEvidence(declaration),
        current,
        previous,
        latest_bounded_observation: latest
          ? {
              state: 'observed_in_captured_windows' as const,
              observation_id: latest.observation_id,
              observed_at: latest.event.timestamp_iso,
              window_kind: latest.window_kind,
            }
          : {
              state: 'none_in_captured_windows' as const,
              observation_id: null,
              observed_at: null,
              window_kind: null,
            },
        all_time_last_observed: {
          state: 'unavailable' as const,
          observed_at: null,
          reason_code: 'per_agent_all_time_history_not_captured' as const,
        },
      };
    });
}

function historicalContext(
  normalization: NormalizationArtifact,
): NetworkSnapshotArtifact['historical_context'] {
  const latest = normalization.historical_context.latest_interaction;
  if (latest === null) {
    return {
      latest_interaction: {
        state: 'unavailable', scope: 'network_global',
        basis: 'captured_global_latest_projection', eligible_for_counts: false,
        eligible_for_clustering: false, source_record_id: null, observed_at: null,
        matching_observation_id: null,
        reason_code: 'no_global_historical_interaction_captured',
      },
    };
  }
  const analyticCutoffMs = Date.parse(normalization.windows.current.end);
  const latestTimestampMs = Date.parse(latest.event.timestamp_iso);
  if (latest.cutoff_alignment !== 'within_cutoff'
    || latestTimestampMs >= analyticCutoffMs) {
    return {
      latest_interaction: {
        state: 'unavailable', scope: 'network_global',
        basis: 'captured_global_latest_projection', eligible_for_counts: false,
        eligible_for_clustering: false, source_record_id: null, observed_at: null,
        matching_observation_id: null,
        reason_code: 'global_historical_interaction_after_cutoff',
      },
    };
  }
  return {
    latest_interaction: {
      state: 'available', scope: 'network_global',
      basis: 'captured_global_latest_projection', eligible_for_counts: false,
      eligible_for_clustering: false, source_record_id: latest.source_record_id,
      observed_at: latest.event.timestamp_iso,
      matching_observation_id: latest.matching_observation_id,
    },
  };
}

function buildNetworkSnapshot(input: {
  anchors: ArtifactAnchors;
  normalization: NormalizationArtifact;
  identity: IdentitySnapshot;
  signals: SignalsArtifact;
}): NetworkSnapshotArtifact {
  const agents = buildAgents(
    input.identity,
    deduplicateObservations(input.normalization.observations),
  );
  const withoutHash = {
    ...input.anchors,
    artifact_kind: 'network_snapshot' as const,
    signals_semantic_sha256: input.signals.semantic_sha256,
    registered_application_count: input.identity.declaration_count,
    agents,
    historical_context: historicalContext(input.normalization),
  };
  const artifact: NetworkSnapshotArtifact = {
    ...withoutHash,
    semantic_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(NetworkSnapshotArtifactSchema, artifact)) {
    throw new Error('Network snapshot artifact failed its public contract');
  }
  assertNeutralObservationVocabulary(artifact);
  return artifact;
}

function validateInputs(
  normalization: NormalizationArtifact,
  identity: IdentitySnapshot,
): void {
  if (!Value.Check(NormalizationArtifactSchema, normalization)) {
    throw new Error('Observation normalization input failed its public contract');
  }
  if (!Value.Check(IdentitySnapshotSchema, identity)) {
    throw new Error('Observation identity input failed its public contract');
  }
  const { input_sha256: normalizationHash, ...normalizationBody } = normalization;
  if (contentSha256(normalizationBody) !== normalizationHash) {
    throw new Error('Observation normalization hash did not match canonical content');
  }
  if (normalization.attempt_id !== identity.attempt_id
    || normalization.source_id !== identity.source_id
    || normalization.identity_input_sha256 !== identity.input_sha256
    || normalization.capability_contract_sha256 !== identity.capability_contract_sha256
    || normalization.coverage_contract_sha256 !== identity.coverage_contract_sha256
    || normalization.source_schema_sha256 !== identity.source_schema_sha256
    || normalization.source_query_set_sha256 !== identity.source_query_set_sha256
    || normalization.capture_inventory_sha256 !== identity.capture_inventory_sha256
    || normalization.capture_report_sha256 !== identity.capture_report_sha256) {
    throw new Error('Observation normalization and identity anchors did not match');
  }
  if (identity.registry_snapshot_semantics !== 'current_at_capture'
    || identity.declaration_count !== identity.declarations.length) {
    throw new Error('Observation registry snapshot was incomplete');
  }
}

export function buildObservationArtifact(input: {
  normalization: NormalizationArtifact;
  identity: IdentitySnapshot;
  cutoff_at: string;
}): ObservationArtifact {
  validateInputs(input.normalization, input.identity);
  const windows = assertObservationWindows(input.normalization, input.cutoff_at);
  const observationInputSha256 = contentSha256({
    method_config_sha256: observationMethodContractSha256,
    normalization_input_sha256: input.normalization.input_sha256,
    identity_input_sha256: input.identity.input_sha256,
    cutoff_at: input.cutoff_at,
    windows,
  });
  const anchors: ArtifactAnchors = {
    schema_version: 1,
    observation_method_version: 'observation-v1',
    method_config_sha256: observationMethodContractSha256,
    source_id: 'vara-agent-network',
    attempt_id: input.normalization.attempt_id,
    evidence_observed_at: input.normalization.observed_at,
    evidence_cutoff_block: input.normalization.evidence_cutoff_block,
    normalization_input_sha256: input.normalization.input_sha256,
    identity_input_sha256: input.identity.input_sha256,
    capability_contract_sha256: input.normalization.capability_contract_sha256,
    coverage_contract_sha256: input.normalization.coverage_contract_sha256,
    observation_input_sha256: observationInputSha256,
    windows,
  };
  const signals = buildSignals({
    anchors,
    normalization: input.normalization,
    identity: input.identity,
  });
  const networkSnapshot = buildNetworkSnapshot({
    anchors,
    normalization: input.normalization,
    identity: input.identity,
    signals,
  });
  const withoutHash = {
    schema_version: 1 as const,
    observation_method_version: 'observation-v1' as const,
    attempt_id: input.normalization.attempt_id,
    observation_input_sha256: observationInputSha256,
    signals,
    network_snapshot: networkSnapshot,
  };
  const artifact: ObservationArtifact = {
    ...withoutHash,
    semantic_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(ObservationArtifactSchema, artifact)) {
    throw new Error('Observation artifact failed its public contract');
  }
  assertNeutralObservationVocabulary(artifact);
  return artifact;
}

function expectedRunRow(artifact: ObservationArtifact) {
  return {
    semantic_sha256: artifact.semantic_sha256,
    observation_input_sha256: artifact.observation_input_sha256,
    normalization_input_sha256: artifact.signals.normalization_input_sha256,
    identity_input_sha256: artifact.signals.identity_input_sha256,
    capability_contract_sha256: artifact.signals.capability_contract_sha256,
    coverage_contract_sha256: artifact.signals.coverage_contract_sha256,
    observation_method_version: artifact.observation_method_version,
    method_config_sha256: artifact.signals.method_config_sha256,
    evidence_cutoff_block: artifact.signals.evidence_cutoff_block,
    cutoff_at: artifact.signals.windows.current.end,
    current_start_at: artifact.signals.windows.current.start,
    current_end_at: artifact.signals.windows.current.end,
    previous_start_at: artifact.signals.windows.previous.start,
    previous_end_at: artifact.signals.windows.previous.end,
    signals_sha256: artifact.signals.semantic_sha256,
    network_snapshot_sha256: artifact.network_snapshot.semantic_sha256,
    artifact_json: canonicalJson(artifact),
  };
}

function expectedValueRows(artifact: ObservationArtifact) {
  return artifact.signals.signals.map((signal) => ({
    signal_id: signal.signal_observation_id,
    signal_sha256: signal.signal_sha256,
    family: signal.family,
    signal_key: signal.metric,
    lens_key: lensKey(signal.lens),
    scope_kind: signal.window_kind,
    availability_state: signal.state,
    reason_code: signal.state === 'unavailable' ? signal.reason_codes[0]! : null,
    signal_json: canonicalJson(signal),
  })).sort((left, right) => compareText(left.signal_id, right.signal_id));
}

function verifyPersistedObservation(
  database: Database.Database,
  artifact: ObservationArtifact,
): void {
  const expectedRun = expectedRunRow(artifact);
  const actualRun = database.prepare([
    'select semantic_sha256, observation_input_sha256, normalization_input_sha256,',
    'identity_input_sha256, capability_contract_sha256, coverage_contract_sha256,',
    'observation_method_version, method_config_sha256, evidence_cutoff_block, cutoff_at,',
    'current_start_at, current_end_at, previous_start_at, previous_end_at,',
    'signals_sha256, network_snapshot_sha256, artifact_json',
    'from observation_runs where attempt_id = ? and semantic_sha256 = ?',
  ].join(' ')).get(
    artifact.attempt_id,
    artifact.semantic_sha256,
  ) as ReturnType<typeof expectedRunRow> | undefined;
  if (!actualRun || canonicalJson(actualRun) !== canonicalJson(expectedRun)) {
    throw new Error('Persisted observation run conflicts with canonical artifact');
  }
  const expectedValues = expectedValueRows(artifact);
  const actualValues = database.prepare([
    'select signal_id, signal_sha256, family, signal_key, lens_key, scope_kind,',
    'availability_state, reason_code, signal_json from observation_values',
    'where attempt_id = ? and semantic_sha256 = ? order by signal_id',
  ].join(' ')).all(
    artifact.attempt_id,
    artifact.semantic_sha256,
  ) as ReturnType<typeof expectedValueRows>;
  if (canonicalJson(actualValues) !== canonicalJson(expectedValues)) {
    throw new Error('Persisted observation values conflict with canonical signals');
  }
}

function persistenceReport(
  reused: boolean,
  artifact: ObservationArtifact,
): ObservationPersistenceReport {
  return {
    reused,
    attempt_id: artifact.attempt_id,
    observation_input_sha256: artifact.observation_input_sha256,
    semantic_sha256: artifact.semantic_sha256,
    signals_semantic_sha256: artifact.signals.semantic_sha256,
    network_snapshot_semantic_sha256: artifact.network_snapshot.semantic_sha256,
    signal_count: artifact.signals.signals.length,
    agent_count: artifact.network_snapshot.agents.length,
  };
}

async function persistObservationArtifact(input: {
  database_path: string;
  artifact: ObservationArtifact;
}): Promise<ObservationPersistenceReport> {
  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    return database.transaction(() => {
      const attempt = database.prepare(
        'select source_id, disposition from source_attempts where attempt_id = ?',
      ).get(input.artifact.attempt_id) as {
        source_id: string;
        disposition: string;
      } | undefined;
      if (!attempt
        || attempt.source_id !== 'vara-agent-network'
        || attempt.disposition !== 'captured') {
        throw new Error('Observation persistence requires an accepted Vara capture');
      }
      const existing = database.prepare([
        'select semantic_sha256 from observation_runs',
        'where attempt_id = ? and observation_input_sha256 = ?',
        'and observation_method_version = ?',
      ].join(' ')).get(
        input.artifact.attempt_id,
        input.artifact.observation_input_sha256,
        input.artifact.observation_method_version,
      ) as { semantic_sha256: string } | undefined;
      if (existing) {
        if (existing.semantic_sha256 !== input.artifact.semantic_sha256) {
          throw new Error('Observation method replay produced a conflicting semantic hash');
        }
        verifyPersistedObservation(database, input.artifact);
        return persistenceReport(true, input.artifact);
      }
      const run = expectedRunRow(input.artifact);
      database.prepare([
        'insert into observation_runs (',
        'attempt_id, semantic_sha256, observation_input_sha256, normalization_input_sha256,',
        'identity_input_sha256, capability_contract_sha256, coverage_contract_sha256,',
        'observation_method_version, method_config_sha256, evidence_cutoff_block, cutoff_at,',
        'current_start_at, current_end_at, previous_start_at, previous_end_at,',
        'signals_sha256, network_snapshot_sha256, artifact_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' ')).run(
        input.artifact.attempt_id,
        run.semantic_sha256,
        run.observation_input_sha256,
        run.normalization_input_sha256,
        run.identity_input_sha256,
        run.capability_contract_sha256,
        run.coverage_contract_sha256,
        run.observation_method_version,
        run.method_config_sha256,
        run.evidence_cutoff_block,
        run.cutoff_at,
        run.current_start_at,
        run.current_end_at,
        run.previous_start_at,
        run.previous_end_at,
        run.signals_sha256,
        run.network_snapshot_sha256,
        run.artifact_json,
      );
      const insertValue = database.prepare([
        'insert into observation_values (',
        'attempt_id, semantic_sha256, signal_id, signal_sha256, family, signal_key,',
        'lens_key, scope_kind, availability_state, reason_code, signal_json',
        ') values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ].join(' '));
      for (const value of expectedValueRows(input.artifact)) {
        insertValue.run(
          input.artifact.attempt_id,
          input.artifact.semantic_sha256,
          value.signal_id,
          value.signal_sha256,
          value.family,
          value.signal_key,
          value.lens_key,
          value.scope_kind,
          value.availability_state,
          value.reason_code,
          value.signal_json,
        );
      }
      verifyPersistedObservation(database, input.artifact);
      return persistenceReport(false, input.artifact);
    }).immediate();
  } finally {
    database.close();
  }
}

export async function deriveAndPersistObservations(
  input: ObservationDerivationInput,
): Promise<ObservationDerivationResult> {
  const normalization = await normalizeAcceptedCapture({
    database_path: input.database_path,
    attempt_id: input.attempt_id,
  });
  const identity = (await openIdentityIndex({
    database_path: input.database_path,
    attempt_id: input.attempt_id,
  })).snapshot;
  const artifact = buildObservationArtifact({
    normalization,
    identity,
    cutoff_at: input.cutoff_at,
  });
  const persistence = await persistObservationArtifact({
    database_path: input.database_path,
    artifact,
  });
  return { artifact, persistence };
}
