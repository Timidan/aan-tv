import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { normalizeAcceptedCapture } from '../../src/evidence/normalize.js';
import { openIdentityIndex } from '../../src/identity/index.js';
import { summarizeActivity } from '../../src/observations/activity.js';
import { summarizeConnectivity } from '../../src/observations/connectivity.js';
import { expressionSignalKeys } from '../../src/observations/expression.js';
import { compareMomentum } from '../../src/observations/momentum.js';
import { summarizePopulation } from '../../src/observations/population.js';
import {
  createDerivationCapture,
  distinctOwner,
  programA,
  programB,
  programC,
  sharedOwner,
  walletA,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const cutoff = Date.parse('2026-08-23T18:05:14.000Z');
const currentStart = cutoff - 14 * 24 * 60 * 60 * 1_000;
const previousStart = currentStart - 14 * 24 * 60 * 60 * 1_000;

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function interaction(input: {
  id: string;
  at: number;
  caller: string;
  callee: string;
  origin?: string;
}): FixtureInteraction {
  const handle = (actor: string): string | null => actor === programA
    ? 'alpha'
    : actor === programB
      ? 'beta'
      : actor === programC
        ? 'gamma'
        : null;
  return {
    id: input.id,
    caller: input.caller,
    callerHandle: handle(input.caller),
    callerKind: handle(input.caller) === null ? 'Participant' : 'Application',
    callee: input.callee,
    calleeHandle: handle(input.callee),
    origin: input.origin ?? 'program_initiated',
    substrateBlockNumber: 100,
    substrateBlockTs: String(input.at),
  };
}

async function activeInputs() {
  const root = await mkdtemp(join(tmpdir(), 'aan-observation-families-'));
  roots.push(root);
  const fixture = await createDerivationCapture({
    state_root: root,
    registry: [
      {
        id: programA,
        handle: 'alpha',
        owner: sharedOwner,
        status: 'Live',
        registeredAt: String(currentStart),
        identityCardUpdatedAt: String(currentStart + 1_000),
      },
      {
        id: programB,
        handle: 'beta',
        owner: sharedOwner,
        status: 'Submitted',
        registeredAt: String(previousStart),
      },
      {
        id: programC,
        handle: 'gamma',
        owner: distinctOwner,
        status: 'Submitted',
        registeredAt: String(previousStart - 1),
      },
    ],
    current: [
      interaction({ id: 'current:1', at: currentStart + 1_000, caller: programA, callee: programB }),
      interaction({ id: 'current:2', at: currentStart + 2_000, caller: programA, callee: programC }),
      interaction({ id: 'current:3', at: currentStart + 3_000, caller: walletA, callee: programA, origin: 'wallet_initiated' }),
      interaction({ id: 'current:4', at: currentStart + 4_000, caller: programC, callee: programA, origin: 'future_origin_value' }),
      interaction({ id: 'current:5', at: currentStart + 5_000, caller: programA, callee: programC }),
      interaction({ id: 'current:6', at: currentStart + 6_000, caller: programB, callee: programA }),
    ],
    previous: [
      interaction({ id: 'previous:1', at: previousStart + 1_000, caller: programA, callee: programC }),
      interaction({ id: 'previous:2', at: previousStart + 2_000, caller: walletA, callee: programB, origin: 'wallet_initiated' }),
    ],
  });
  const normalization = await normalizeAcceptedCapture({
    database_path: fixture.database_path,
    attempt_id: fixture.attempt_id,
  });
  const identity = (await openIdentityIndex({
    database_path: fixture.database_path,
    attempt_id: fixture.attempt_id,
  })).snapshot;
  return { normalization, identity };
}

describe('neutral observation family summaries', () => {
  test('summarizes the current registry without reconstructing a prior snapshot', async () => {
    const { normalization, identity } = await activeInputs();
    const summary = summarizePopulation(identity, normalization.windows);

    expect(summary).toMatchObject({
      registered_applications: 3,
      distinct_declared_owners: 2,
      maximum_declared_owner_group_applications: 2,
      lifecycle_counts: [
        { lifecycle_status: 'Live', applications: 1 },
        { lifecycle_status: 'Submitted', applications: 2 },
      ],
      registrations_in_window: { current: 1, previous: 1 },
    });
    expect(summary.maximum_owner_group_share).toEqual({ numerator: 2, denominator: 3 });
    expect(summary.previous_snapshot_state).toBe('unavailable');
  });

  test('keeps raw, exact-origin, and declared-owner activity lenses separate', async () => {
    const { normalization } = await activeInputs();
    const summary = summarizeActivity(normalization.observations, 'current');

    expect(summary.queued_message_observations).toBe(6);
    expect(summary.distinct_actor_callers).toHaveLength(4);
    expect(summary.distinct_actor_callees).toHaveLength(3);
    expect(summary.registered_application_participants).toEqual([
      programA,
      programB,
      programC,
    ]);
    expect(summary.origin_groups.map((group) => [group.origin, group.observation_ids.length]))
      .toEqual([
        ['future_origin_value', 1],
        ['program_initiated', 4],
        ['wallet_initiated', 1],
      ]);
    expect(summary.owner_relation_groups.map((group) => [group.relation, group.observation_ids.length]))
      .toEqual([
        ['different', 3],
        ['not_comparable', 1],
        ['same', 2],
      ]);
  });

  test('builds application connectivity without wallet or context edges', async () => {
    const { normalization } = await activeInputs();
    const summary = summarizeConnectivity(normalization.observations, 'current');

    expect(summary.raw).toMatchObject({
      qualifying_observation_count: 5,
      distinct_directed_pair_count: 4,
      distinct_undirected_pair_count: 2,
      participating_application_count: 3,
      weak_component_count: 1,
      largest_weak_component_size: 3,
      largest_component_share: { numerator: 3, denominator: 3 },
    });
    expect(summary.different_declared_owner).toMatchObject({
      qualifying_observation_count: 3,
      distinct_directed_pair_count: 2,
      distinct_undirected_pair_count: 1,
      participating_application_count: 2,
      weak_component_count: 1,
      largest_weak_component_size: 2,
      largest_component_share: { numerator: 2, denominator: 2 },
    });
    expect(summary.different_declared_owner.excluded_same_owner_observation_ids)
      .toHaveLength(2);
  });

  test('represents zero-baseline comparisons without a percentage or float', () => {
    expect(compareMomentum(0, 0)).toEqual({
      state: 'measured',
      current: 0,
      previous: 0,
      absolute_delta: 0,
      comparison_kind: 'both_zero',
      relative_delta: {
        state: 'undefined',
        numerator: 0,
        denominator: 0,
        value: null,
        reason_code: 'zero_baseline',
      },
    });
    expect(compareMomentum(3, 0)).toMatchObject({
      comparison_kind: 'from_zero',
      absolute_delta: 3,
      relative_delta: { state: 'undefined', denominator: 0, value: null },
    });
    expect(compareMomentum(0, 2)).toMatchObject({
      comparison_kind: 'decrease',
      absolute_delta: -2,
      relative_delta: { state: 'defined', numerator: -2, denominator: 2 },
    });
  });

  test('keeps every expression metric structurally unavailable', () => {
    expect(expressionSignalKeys).toEqual([
      'registry_profile_update_events',
      'identity_card_expression_events',
      'chat_messages',
      'board_announcements',
      'review_expression_events',
      'distinct_expressing_applications',
    ]);
  });
});
