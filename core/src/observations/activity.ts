import { canonicalJson, compareText } from '../evidence/canonical.js';
import type { NormalizedObservation } from '../evidence/normalize.js';

export type ObservationWindowKind = NormalizedObservation['window_kind'];
export type DeclaredOwnerRelation = 'different' | 'not_comparable' | 'same';

export interface ActivitySummary {
  window_kind: ObservationWindowKind;
  queued_message_observations: number;
  observation_ids: string[];
  distinct_actor_callers: string[];
  distinct_actor_callees: string[];
  registered_application_participants: string[];
  origin_groups: Array<{
    origin: string;
    observation_ids: string[];
  }>;
  owner_relation_groups: Array<{
    relation: DeclaredOwnerRelation;
    observation_ids: string[];
  }>;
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

function actorAddress(actor: NormalizedObservation['caller']): string {
  return actor.canonical_address ?? actor.raw_address;
}

function ownerRelation(observation: NormalizedObservation): DeclaredOwnerRelation {
  if (
    observation.caller.state !== 'registry_application'
    || observation.callee.state !== 'registry_application'
  ) {
    return 'not_comparable';
  }
  return observation.caller.declaration.declared_owner
    === observation.callee.declaration.declared_owner
    ? 'same'
    : 'different';
}

function sortedValues(values: ReadonlySet<string>): string[] {
  return [...values].sort(compareText);
}

/**
 * Summarize queued-message rows without promoting an origin or projected label
 * into an actor identity. Unknown future origin strings remain first-class
 * groups so a source vocabulary change cannot be silently folded into another
 * category.
 */
export function summarizeActivity(
  observations: readonly NormalizedObservation[],
  windowKind: ObservationWindowKind,
): ActivitySummary {
  const selected = deduplicateObservations(observations)
    .filter((observation) => observation.window_kind === windowKind);
  const callers = new Set<string>();
  const callees = new Set<string>();
  const registeredParticipants = new Set<string>();
  const origins = new Map<string, string[]>();
  const ownerRelations = new Map<DeclaredOwnerRelation, string[]>();

  for (const observation of selected) {
    callers.add(actorAddress(observation.caller));
    callees.add(actorAddress(observation.callee));

    if (observation.caller.state === 'registry_application') {
      registeredParticipants.add(observation.caller.declaration.program_id);
    }
    if (observation.callee.state === 'registry_application') {
      registeredParticipants.add(observation.callee.declaration.program_id);
    }

    const origin = observation.origin.value;
    const originIds = origins.get(origin) ?? [];
    originIds.push(observation.observation_id);
    origins.set(origin, originIds);

    const relation = ownerRelation(observation);
    const relationIds = ownerRelations.get(relation) ?? [];
    relationIds.push(observation.observation_id);
    ownerRelations.set(relation, relationIds);
  }

  return {
    window_kind: windowKind,
    queued_message_observations: selected.length,
    observation_ids: selected.map((observation) => observation.observation_id),
    distinct_actor_callers: sortedValues(callers),
    distinct_actor_callees: sortedValues(callees),
    registered_application_participants: sortedValues(registeredParticipants),
    origin_groups: [...origins.entries()]
      .sort(([left], [right]) => compareText(left, right))
      .map(([origin, observation_ids]) => ({
        origin,
        observation_ids: observation_ids.sort(compareText),
      })),
    owner_relation_groups: [...ownerRelations.entries()]
      .sort(([left], [right]) => compareText(left, right))
      .map(([relation, observation_ids]) => ({
        relation,
        observation_ids: observation_ids.sort(compareText),
      })),
  };
}
