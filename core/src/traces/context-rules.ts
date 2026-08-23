import type { NormalizedObservation } from '../evidence/normalize.js';
import type { RawRecordRef } from '../identity/index.js';
import { compareText, contentSha256 } from './stable-id.js';
import type { ContextMethod, ContextSensitivity } from './types.js';

export const ContextMethodV1: Readonly<ContextMethod> = Object.freeze({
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
});

export interface SharedRegisteredProgram {
  program_id: string;
  declaration_evidence: RawRecordRef;
}

export interface ContextLink {
  left: NormalizedObservation;
  right: NormalizedObservation;
  actual_adjacent_gap_ms: number;
  shared_registered_programs: SharedRegisteredProgram[];
}

export interface ContextGroup {
  members: NormalizedObservation[];
  links: ContextLink[];
}

function registeredPrograms(
  observation: NormalizedObservation,
): Map<string, SharedRegisteredProgram> {
  const programs = new Map<string, SharedRegisteredProgram>();
  for (const actor of [observation.caller, observation.callee]) {
    if (actor.state !== 'registry_application') continue;
    programs.set(actor.canonical_address, {
      program_id: actor.canonical_address,
      declaration_evidence: actor.declaration.evidence,
    });
  }
  return programs;
}

function sharedPrograms(
  left: NormalizedObservation,
  right: NormalizedObservation,
): SharedRegisteredProgram[] {
  const leftPrograms = registeredPrograms(left);
  const rightPrograms = registeredPrograms(right);
  return [...leftPrograms.entries()]
    .filter(([programId]) => rightPrograms.has(programId))
    .map(([, program]) => program)
    .sort((a, b) => compareText(a.program_id, b.program_id));
}

function epoch(observation: NormalizedObservation): number {
  const result = Number(observation.event.timestamp_raw_ms);
  if (!Number.isSafeInteger(result)) {
    throw new Error('Observation timestamp was not safe epoch milliseconds');
  }
  return result;
}

function clusterWindow(
  observations: NormalizedObservation[],
  maxAdjacentGapMs: number,
): ContextGroup[] {
  const ordered = [...observations].sort((left, right) => (
    epoch(left) - epoch(right)
    || compareText(left.observation_id, right.observation_id)
  ));
  const groups: ContextGroup[] = [];
  for (const observation of ordered) {
    const current = groups.at(-1);
    if (!current) {
      groups.push({ members: [observation], links: [] });
      continue;
    }
    const previous = current.members.at(-1)!;
    const shared = sharedPrograms(previous, observation);
    const adjacentGap = epoch(observation) - epoch(previous);
    const clusterSpan = epoch(observation) - epoch(current.members[0]!);
    const canJoin = shared.length > 0
      && adjacentGap <= maxAdjacentGapMs
      && clusterSpan <= ContextMethodV1.max_cluster_span_ms
      && current.members.length < ContextMethodV1.max_observations;
    if (!canJoin) {
      groups.push({ members: [observation], links: [] });
      continue;
    }
    current.members.push(observation);
    current.links.push({
      left: previous,
      right: observation,
      actual_adjacent_gap_ms: adjacentGap,
      shared_registered_programs: shared,
    });
  }
  return groups;
}

export function clusterObservations(
  observations: NormalizedObservation[],
  maxAdjacentGapMs: number = ContextMethodV1.max_adjacent_gap_ms,
): ContextGroup[] {
  if (!Number.isSafeInteger(maxAdjacentGapMs) || maxAdjacentGapMs < 0) {
    throw new Error('Context gap must be a non-negative safe integer');
  }
  return (['previous', 'current'] as const).flatMap((windowKind) => clusterWindow(
    observations.filter((observation) => observation.window_kind === windowKind),
    maxAdjacentGapMs,
  ));
}

export function contextSensitivity(
  observations: NormalizedObservation[],
): ContextSensitivity[] {
  return ([120_000, 300_000, 600_000] as const).map((gap) => {
    const clusters = clusterObservations(observations, gap)
      .filter((group) => group.members.length > 1);
    const memberships = clusters.map((group) => (
      group.members.map((member) => member.observation_id)
    ));
    return {
      max_adjacent_gap_ms: gap,
      context_cluster_count: clusters.length,
      clustered_observation_count: clusters.reduce(
        (count, group) => count + group.members.length,
        0,
      ),
      max_cluster_size: clusters.reduce(
        (largest, group) => Math.max(largest, group.members.length),
        0,
      ),
      membership_sha256: contentSha256({
        method: 'context-sensitivity-v1',
        max_adjacent_gap_ms: gap,
        memberships,
      }),
    };
  });
}
