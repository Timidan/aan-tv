import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { normalizeAcceptedCapture } from '../../src/evidence/normalize.js';
import { summarizeActivity } from '../../src/observations/activity.js';
import { summarizeConnectivity } from '../../src/observations/connectivity.js';
import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import {
  actorId,
  createDerivationCapture,
  distinctOwner,
  programA,
  programB,
  programC,
  sharedOwner,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const cutoffAt = '2026-08-23T18:05:14.000Z';
const currentStart = Date.parse('2026-08-09T18:05:14.000Z');
const derivationTimeoutMs = 15_000;

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function row(input: {
  id: string;
  offset: number;
  caller: string;
  callee: string;
  block?: number;
}): FixtureInteraction {
  const label = (address: string): string | null => address === programA
    ? 'alpha'
    : address === programB
      ? 'beta'
      : address === programC
        ? 'gamma'
        : address === actorId('6')
          ? 'delta'
          : null;
  return {
    id: input.id,
    caller: input.caller,
    callerHandle: label(input.caller),
    callerKind: 'Application',
    callee: input.callee,
    calleeHandle: label(input.callee),
    origin: 'program_initiated',
    substrateBlockNumber: input.block ?? 100,
    substrateBlockTs: String(currentStart + input.offset),
  };
}

async function normalized(rows: FixtureInteraction[]) {
  const root = await mkdtemp(join(tmpdir(), 'aan-observation-property-'));
  roots.push(root);
  const fixture = await createDerivationCapture({ state_root: root, current: rows });
  return normalizeAcceptedCapture({
    database_path: fixture.database_path,
    attempt_id: fixture.attempt_id,
  });
}

function derivedSemanticView(
  result: Awaited<ReturnType<typeof deriveAndPersistObservations>>,
) {
  const signals = result.artifact.signals.signals.map((signal) => ({
    signal_series_id: signal.signal_series_id,
    family: signal.family,
    metric: signal.metric,
    window_kind: signal.window_kind,
    lens: signal.lens,
    state: signal.state,
    measure: signal.measure.kind === 'comparison'
      ? {
          kind: signal.measure.kind,
          current_membership_set_sha256: signal.measure.current_membership_set_sha256,
          previous_membership_set_sha256: signal.measure.previous_membership_set_sha256,
          current: signal.measure.current,
          previous: signal.measure.previous,
          absolute_delta: signal.measure.absolute_delta,
          comparison_kind: signal.measure.comparison_kind,
          relative_delta: signal.measure.relative_delta,
          membership_change: signal.measure.membership_change,
        }
      : signal.measure,
    derivation_rule: signal.derivation_rule,
    membership_set_sha256: signal.membership_set_sha256,
    filter: signal.filter,
    accounting: signal.accounting,
    reason_codes: signal.reason_codes,
  })).sort((left, right) => (
    (left.signal_series_id + ':' + left.window_kind)
      .localeCompare(right.signal_series_id + ':' + right.window_kind)
  ));
  return {
    signals,
    agents: result.artifact.network_snapshot.agents,
    historical_context: result.artifact.network_snapshot.historical_context,
  };
}

describe('T06 deterministic observation properties', () => {
  test('shuffling and exact duplicates cannot change activity or connectivity summaries', async () => {
    const artifact = await normalized([
      row({ id: 'interaction:1', offset: 1_000, caller: programA, callee: programB }),
      row({ id: 'interaction:2', offset: 2_000, caller: programA, callee: programC }),
      row({ id: 'interaction:3', offset: 3_000, caller: programC, callee: programA }),
    ]);
    const [first, second, third] = artifact.observations;
    const permuted = [third!, first!, second!, second!, first!];

    expect(summarizeActivity(permuted, 'current'))
      .toEqual(summarizeActivity(artifact.observations, 'current'));
    expect(summarizeConnectivity(permuted, 'current'))
      .toEqual(summarizeConnectivity(artifact.observations, 'current'));
  });

  test('shuffled source rows preserve the complete derived semantic view', async () => {
    const rows = [
      row({ id: 'interaction:1', offset: 1_000, caller: programA, callee: programB }),
      row({ id: 'interaction:2', offset: 2_000, caller: programA, callee: programC }),
      row({ id: 'interaction:3', offset: 3_000, caller: programC, callee: programA }),
    ];
    const firstRoot = await mkdtemp(join(tmpdir(), 'aan-observation-full-shuffle-a-'));
    const secondRoot = await mkdtemp(join(tmpdir(), 'aan-observation-full-shuffle-b-'));
    roots.push(firstRoot, secondRoot);
    const firstFixture = await createDerivationCapture({
      state_root: firstRoot,
      attempt_id: 'full-shuffle-fixture',
      current: rows,
    });
    const secondFixture = await createDerivationCapture({
      state_root: secondRoot,
      attempt_id: 'full-shuffle-fixture',
      current: [rows[2]!, rows[0]!, rows[1]!],
    });

    const first = await deriveAndPersistObservations({
      database_path: firstFixture.database_path,
      attempt_id: firstFixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const second = await deriveAndPersistObservations({
      database_path: secondFixture.database_path,
      attempt_id: secondFixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    expect(derivedSemanticView(second)).toEqual(derivedSemanticView(first));
    expect(second.artifact.observation_input_sha256)
      .not.toBe(first.artifact.observation_input_sha256);
  }, derivationTimeoutMs);

  test('a reused observation ID with different facts fails closed', async () => {
    const artifact = await normalized([
      row({ id: 'interaction:1', offset: 1_000, caller: programA, callee: programB }),
    ]);
    const original = artifact.observations[0]!;
    const conflicting = {
      ...original,
      origin: { ...original.origin, value: 'wallet_initiated' },
    };

    expect(() => summarizeActivity([original, conflicting], 'current'))
      .toThrow('Conflicting observation representation');
    expect(() => summarizeConnectivity([original, conflicting], 'current'))
      .toThrow('Conflicting observation representation');
  });

  test('counts disconnected components, fan-out, and a reverse edge without inventing context', async () => {
    const programD = actorId('6');
    const artifactRoot = await mkdtemp(join(tmpdir(), 'aan-observation-components-'));
    roots.push(artifactRoot);
    const fixture = await createDerivationCapture({
      state_root: artifactRoot,
      registry: [
        { id: programA, handle: 'alpha', owner: sharedOwner },
        { id: programB, handle: 'beta', owner: sharedOwner },
        { id: programC, handle: 'gamma', owner: distinctOwner },
        { id: programD, handle: 'delta', owner: actorId('7') },
      ],
      current: [
        row({ id: 'interaction:1', offset: 1_000, caller: programA, callee: programB }),
        row({ id: 'interaction:2', offset: 2_000, caller: programB, callee: programA }),
        row({ id: 'interaction:3', offset: 3_000, caller: programC, callee: programD }),
      ],
    });
    const artifact = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const connectivity = summarizeConnectivity(artifact.observations, 'current').raw;

    expect(connectivity).toMatchObject({
      distinct_directed_pair_count: 3,
      distinct_undirected_pair_count: 2,
      participating_application_count: 4,
      weak_component_count: 2,
      largest_weak_component_size: 2,
      largest_component_share: { numerator: 2, denominator: 4 },
    });

    const result = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const largestComponent = result.artifact.signals.signals.find((signal) => (
      signal.family === 'connectivity'
      && signal.metric === 'largest_weak_component_size'
      && signal.window_kind === 'current'
      && signal.lens.kind === 'raw'
    ));
    expect(largestComponent).toMatchObject({
      measure: { kind: 'count', value: 2 },
      accounting: { included_count: 2 },
    });
  });

  test('an after-cutoff global row remains non-counting and unavailable as public history', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-after-cutoff-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      last_observed: row({
        id: 'interaction:future-block',
        offset: 1_000,
        caller: programA,
        callee: programB,
        block: 101,
      }),
    });
    const result = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const activity = result.artifact.signals.signals.find((signal) => (
      signal.family === 'activity'
      && signal.metric === 'queued_message_observations'
      && signal.window_kind === 'current'
      && signal.lens.kind === 'raw'
    ));

    expect(activity).toMatchObject({ state: 'measured', measure: { value: 0 } });
    expect(result.artifact.network_snapshot.historical_context.latest_interaction)
      .toEqual({
        state: 'unavailable',
        scope: 'network_global',
        basis: 'captured_global_latest_projection',
        eligible_for_counts: false,
        eligible_for_clustering: false,
        source_record_id: null,
        observed_at: null,
        matching_observation_id: null,
        reason_code: 'global_historical_interaction_after_cutoff',
      });
  });

  test.each([1_209_600_000, 1_209_600_001])(
    'a global row at or after the analytic cutoff is unavailable at offset %i',
    async (offset) => {
      const root = await mkdtemp(join(tmpdir(), 'aan-observation-after-time-cutoff-'));
      roots.push(root);
      const fixture = await createDerivationCapture({
        state_root: root,
        last_observed: row({
          id: 'interaction:future-time',
          offset,
          caller: programA,
          callee: programB,
          block: 100,
        }),
      });
      const result = await deriveAndPersistObservations({
        database_path: fixture.database_path,
        attempt_id: fixture.attempt_id,
        cutoff_at: cutoffAt,
      });

      expect(result.artifact.network_snapshot.historical_context.latest_interaction)
        .toMatchObject({
          state: 'unavailable',
          source_record_id: null,
          observed_at: null,
          reason_code: 'global_historical_interaction_after_cutoff',
        });
    },
  );
});
