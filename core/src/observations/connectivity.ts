import { canonicalJson, compareText } from '../evidence/canonical.js';
import type { NormalizedObservation } from '../evidence/normalize.js';

type ObservationWindowKind = NormalizedObservation['window_kind'];

export interface DirectedApplicationPair {
  caller_program_id: string;
  callee_program_id: string;
}

export interface UndirectedApplicationPair {
  application_ids: [string, string];
}

export interface WeakComponent {
  application_ids: string[];
}

export interface ConnectivityLens {
  qualifying_observation_count: number;
  qualifying_observation_ids: string[];
  distinct_directed_pair_count: number;
  directed_pairs: DirectedApplicationPair[];
  distinct_undirected_pair_count: number;
  undirected_pairs: UndirectedApplicationPair[];
  participating_application_count: number;
  participating_application_ids: string[];
  weak_component_count: number;
  weak_components: WeakComponent[];
  largest_weak_component_size: number;
  largest_component_share: {
    numerator: number;
    denominator: number;
  };
}

export interface DifferentDeclaredOwnerConnectivityLens extends ConnectivityLens {
  excluded_same_owner_observation_ids: string[];
}

export interface ConnectivitySummary {
  window_kind: ObservationWindowKind;
  raw: ConnectivityLens;
  different_declared_owner: DifferentDeclaredOwnerConnectivityLens;
}

interface ApplicationObservation {
  observation_id: string;
  caller_program_id: string;
  callee_program_id: string;
  same_declared_owner: boolean;
}

function deduplicateObservations(
  observations: readonly NormalizedObservation[],
): NormalizedObservation[] {
  const byId = new Map<string, { canonical: string; observation: NormalizedObservation }>();
  for (const observation of observations) {
    const canonical = canonicalJson(observation);
    const prior = byId.get(observation.observation_id);
    if (prior) {
      if (prior.canonical !== canonical) {
        throw new Error(
          'Conflicting observation representation for ID: ' + observation.observation_id,
        );
      }
      continue;
    }
    byId.set(observation.observation_id, { canonical, observation });
  }
  return [...byId.values()]
    .map(({ observation }) => observation)
    .sort((left, right) => compareText(left.observation_id, right.observation_id));
}

function applicationObservation(
  observation: NormalizedObservation,
): ApplicationObservation | null {
  if (
    observation.caller.state !== 'registry_application'
    || observation.callee.state !== 'registry_application'
  ) {
    return null;
  }
  return {
    observation_id: observation.observation_id,
    caller_program_id: observation.caller.declaration.program_id,
    callee_program_id: observation.callee.declaration.program_id,
    same_declared_owner: observation.caller.declaration.declared_owner
      === observation.callee.declaration.declared_owner,
  };
}

function compareDirected(left: DirectedApplicationPair, right: DirectedApplicationPair): number {
  return compareText(left.caller_program_id, right.caller_program_id)
    || compareText(left.callee_program_id, right.callee_program_id);
}

function compareUndirected(
  left: UndirectedApplicationPair,
  right: UndirectedApplicationPair,
): number {
  return compareText(left.application_ids[0], right.application_ids[0])
    || compareText(left.application_ids[1], right.application_ids[1]);
}

function weakComponents(
  participants: readonly string[],
  pairs: readonly UndirectedApplicationPair[],
): WeakComponent[] {
  const adjacency = new Map(participants.map((programId) => [programId, new Set<string>()]));
  for (const pair of pairs) {
    const [left, right] = pair.application_ids;
    adjacency.get(left)?.add(right);
    adjacency.get(right)?.add(left);
  }

  const visited = new Set<string>();
  const components: WeakComponent[] = [];
  for (const startingProgram of participants) {
    if (visited.has(startingProgram)) continue;
    const pending = [startingProgram];
    const members: string[] = [];
    visited.add(startingProgram);
    while (pending.length > 0) {
      const programId = pending.pop();
      if (programId === undefined) break;
      members.push(programId);
      const neighbors = [...(adjacency.get(programId) ?? [])].sort(compareText);
      for (let index = neighbors.length - 1; index >= 0; index -= 1) {
        const neighbor = neighbors[index];
        if (neighbor !== undefined && !visited.has(neighbor)) {
          visited.add(neighbor);
          pending.push(neighbor);
        }
      }
    }
    components.push({ application_ids: members.sort(compareText) });
  }
  return components.sort((left, right) => compareText(
    left.application_ids.join('\0'),
    right.application_ids.join('\0'),
  ));
}

function summarizeLens(observations: readonly ApplicationObservation[]): ConnectivityLens {
  const directedByKey = new Map<string, DirectedApplicationPair>();
  const undirectedByKey = new Map<string, UndirectedApplicationPair>();
  const participants = new Set<string>();

  for (const observation of observations) {
    const directed: DirectedApplicationPair = {
      caller_program_id: observation.caller_program_id,
      callee_program_id: observation.callee_program_id,
    };
    directedByKey.set(
      observation.caller_program_id + '\0' + observation.callee_program_id,
      directed,
    );

    const left = compareText(observation.caller_program_id, observation.callee_program_id) <= 0
      ? observation.caller_program_id
      : observation.callee_program_id;
    const right = left === observation.caller_program_id
      ? observation.callee_program_id
      : observation.caller_program_id;
    undirectedByKey.set(left + '\0' + right, { application_ids: [left, right] });
    participants.add(observation.caller_program_id);
    participants.add(observation.callee_program_id);
  }

  const directedPairs = [...directedByKey.values()].sort(compareDirected);
  const undirectedPairs = [...undirectedByKey.values()].sort(compareUndirected);
  const participantIds = [...participants].sort(compareText);
  const components = weakComponents(participantIds, undirectedPairs);
  const largestComponent = components.reduce(
    (largest, component) => Math.max(largest, component.application_ids.length),
    0,
  );

  return {
    qualifying_observation_count: observations.length,
    qualifying_observation_ids: observations
      .map((observation) => observation.observation_id)
      .sort(compareText),
    distinct_directed_pair_count: directedPairs.length,
    directed_pairs: directedPairs,
    distinct_undirected_pair_count: undirectedPairs.length,
    undirected_pairs: undirectedPairs,
    participating_application_count: participantIds.length,
    participating_application_ids: participantIds,
    weak_component_count: components.length,
    weak_components: components,
    largest_weak_component_size: largestComponent,
    largest_component_share: {
      numerator: largestComponent,
      denominator: participantIds.length,
    },
  };
}

/**
 * Build topology only from rows whose caller and callee both resolve through a
 * captured registry declaration. The raw lens remains intact; the adjusted
 * lens excludes rows only when those two declarations expose the same owner.
 */
export function summarizeConnectivity(
  observations: readonly NormalizedObservation[],
  windowKind: ObservationWindowKind,
): ConnectivitySummary {
  const applicationObservations = deduplicateObservations(observations)
    .filter((observation) => observation.window_kind === windowKind)
    .map(applicationObservation)
    .filter((observation): observation is ApplicationObservation => observation !== null);
  const differentOwner = applicationObservations.filter(
    (observation) => !observation.same_declared_owner,
  );
  const excludedSameOwnerIds = applicationObservations
    .filter((observation) => observation.same_declared_owner)
    .map((observation) => observation.observation_id)
    .sort(compareText);

  return {
    window_kind: windowKind,
    raw: summarizeLens(applicationObservations),
    different_declared_owner: {
      ...summarizeLens(differentOwner),
      excluded_same_owner_observation_ids: excludedSameOwnerIds,
    },
  };
}
