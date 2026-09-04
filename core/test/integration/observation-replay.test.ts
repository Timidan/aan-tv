import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import {
  createDerivationCapture,
  programA,
  programB,
  programC,
  walletA,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const cutoffAt = '2026-08-23T18:05:14.000Z';
const currentStart = Date.parse('2026-08-09T18:05:14.000Z');

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function interaction(input: {
  id: string;
  offset_ms: number;
  caller: string;
  callee: string;
  origin?: string;
  previous?: boolean;
}): FixtureInteraction {
  const label = (address: string): string | null => address === programA
    ? 'alpha'
    : address === programB
      ? 'beta'
      : address === programC
        ? 'gamma'
        : null;
  return {
    id: input.id,
    caller: input.caller,
    callerHandle: label(input.caller),
    callerKind: label(input.caller) === null ? 'Participant' : 'Application',
    callee: input.callee,
    calleeHandle: label(input.callee),
    origin: input.origin ?? 'program_initiated',
    substrateBlockNumber: input.previous ? 80 : 100,
    substrateBlockTs: String(
      currentStart + input.offset_ms - (input.previous ? 14 * 24 * 60 * 60 * 1_000 : 0),
    ),
  };
}

function findSignal(
  result: Awaited<ReturnType<typeof deriveAndPersistObservations>>,
  family: string,
  metric: string,
  windowKind: string,
  lensKind = 'raw',
  lensOrigin?: string,
) {
  if (lensKind === 'upstream_origin' && lensOrigin === undefined) {
    throw new Error('Upstream-origin signal lookup requires the exact origin value');
  }
  const found = result.artifact.signals.signals.find((signal) => (
    signal.family === family
    && signal.metric === metric
    && signal.window_kind === windowKind
    && signal.lens.kind === lensKind
    && (lensOrigin === undefined
      || (signal.lens.kind === 'upstream_origin' && signal.lens.origin === lensOrigin))
  ));
  if (!found) {
    throw new Error('Missing test signal: '
      + [family, metric, windowKind, lensKind, lensOrigin].filter(Boolean).join('/'));
  }
  return found;
}

describe('T06 observation derivation and immutable replay', () => {
  test('persists a quiet complete network without turning unavailable expression into zero', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-quiet-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });

    const first = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const second = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    expect(first.persistence).toMatchObject({
      reused: false,
      signal_count: expect.any(Number),
      agent_count: 3,
    });
    expect(second.persistence).toEqual({ ...first.persistence, reused: true });
    expect(second.artifact).toEqual(first.artifact);
    expect(findSignal(first, 'population', 'registered_applications', 'snapshot', 'registry_snapshot'))
      .toMatchObject({ state: 'measured', measure: { kind: 'count', value: 3 } });
    expect(findSignal(first, 'activity', 'queued_message_observations', 'current'))
      .toMatchObject({
        state: 'measured',
        measure: { kind: 'count', value: 0 },
        reason_codes: ['complete_interaction_window_no_observations'],
      });
    expect(findSignal(first, 'expression', 'chat_messages', 'current'))
      .toMatchObject({
        state: 'unavailable',
        measure: { kind: 'unavailable', value: null, numerator: null, denominator: null },
        reason_codes: ['expression_source_not_in_capture_contract'],
      });
    expect(findSignal(first, 'connectivity', 'largest_component_share', 'current'))
      .toMatchObject({
        state: 'unavailable',
        measure: { kind: 'unavailable', value: null, numerator: null, denominator: null },
        reason_codes: ['zero_participating_application_denominator'],
      });
    expect(findSignal(first, 'momentum', 'queued_message_observations_change', 'current_vs_previous'))
      .toMatchObject({
        state: 'measured',
        measure: {
          kind: 'comparison',
          current: 0,
          previous: 0,
          comparison_kind: 'both_zero',
          relative_delta: { state: 'undefined', denominator: 0, value: null },
        },
      });
    expect(first.artifact.network_snapshot.agents).toHaveLength(3);
    expect(first.artifact.network_snapshot.agents.every((agent) => (
      agent.current.incident_observations === 0
      && agent.previous.incident_observations === 0
      && agent.all_time_last_observed.state === 'unavailable'
    ))).toBe(true);

    const database = new Database(fixture.database_path, { readonly: true });
    try {
      expect(database.prepare('select count(*) as count from observation_runs').get())
        .toEqual({ count: 1 });
      expect(database.prepare('select count(*) as count from observation_values').get())
        .toEqual({ count: first.persistence.signal_count });
      expect(database.pragma('foreign_key_check')).toEqual([]);
    } finally {
      database.close();
    }
  });

  test('keeps activity, origin, owner relation, and application topology as separate records', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-active-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [
        interaction({ id: 'current:1', offset_ms: 1_000, caller: programA, callee: programB }),
        interaction({ id: 'current:2', offset_ms: 2_000, caller: programA, callee: programC }),
        interaction({ id: 'current:3', offset_ms: 3_000, caller: walletA, callee: programA, origin: 'wallet_initiated' }),
        interaction({ id: 'current:4', offset_ms: 4_000, caller: programC, callee: programA }),
        interaction({ id: 'current:5', offset_ms: 5_000, caller: programA, callee: programC }),
      ],
      previous: [
        interaction({ id: 'previous:1', offset_ms: 1_000, caller: programA, callee: programC, previous: true }),
      ],
    });

    const result = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    expect(findSignal(result, 'activity', 'queued_message_observations', 'current'))
      .toMatchObject({ measure: { value: 5 } });
    expect(findSignal(
      result,
      'activity',
      'queued_message_observations',
      'current',
      'upstream_origin',
      'program_initiated',
    ))
      .toBeDefined();
    const sameOwner = result.artifact.signals.signals.find((signal) => (
      signal.family === 'activity'
      && signal.metric === 'queued_message_observations'
      && signal.window_kind === 'current'
      && signal.lens.kind === 'declared_owner_relation'
      && signal.lens.relation === 'same'
    ));
    expect(sameOwner).toMatchObject({ measure: { value: 1 } });
    expect(findSignal(result, 'connectivity', 'distinct_directed_application_pairs', 'current'))
      .toMatchObject({ measure: { value: 3 } });
    expect(findSignal(
      result,
      'connectivity',
      'distinct_directed_application_pairs',
      'current',
      'different_declared_owner',
    )).toMatchObject({ measure: { value: 2 } });
    expect(findSignal(result, 'momentum', 'queued_message_observations_change', 'current_vs_previous'))
      .toMatchObject({ measure: { current: 5, previous: 1, absolute_delta: 4 } });

    const alpha = result.artifact.network_snapshot.agents.find(
      (agent) => agent.program_id === programA,
    );
    expect(alpha).toMatchObject({
      current: {
        outgoing_queued_observations: 3,
        incoming_queued_observations: 2,
        incident_observations: 5,
        distinct_registered_application_counterparts: 2,
      },
      latest_bounded_observation: { state: 'observed_in_captured_windows' },
      all_time_last_observed: { state: 'unavailable' },
    });
  });

  test('keeps an unknown exact origin complete across both windows and momentum', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-unknown-origin-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [
        interaction({
          id: 'current:unknown-origin',
          offset_ms: 1_000,
          caller: programA,
          callee: programB,
          origin: 'future_origin_value',
        }),
      ],
    });

    const result = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });

    expect(findSignal(
      result,
      'activity',
      'queued_message_observations',
      'current',
      'upstream_origin',
      'future_origin_value',
    )).toMatchObject({ measure: { value: 1 } });
    expect(findSignal(
      result,
      'activity',
      'queued_message_observations',
      'previous',
      'upstream_origin',
      'future_origin_value',
    )).toMatchObject({ measure: { value: 0 } });
    expect(findSignal(
      result,
      'momentum',
      'queued_message_observations_change',
      'current_vs_previous',
      'upstream_origin',
      'future_origin_value',
    )).toMatchObject({
      measure: {
        current: 1,
        previous: 0,
        absolute_delta: 1,
        comparison_kind: 'from_zero',
      },
    });
  });

  test('counts an older in-window backfill only in its new immutable capture', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-backfill-'));
    roots.push(root);
    const original = interaction({
      id: 'current:original',
      offset_ms: 2_000,
      caller: programA,
      callee: programB,
    });
    const before = await createDerivationCapture({
      state_root: root,
      attempt_id: 'before-backfill',
      current: [original],
    });
    const beforeResult = await deriveAndPersistObservations({
      database_path: before.database_path,
      attempt_id: before.attempt_id,
      cutoff_at: cutoffAt,
    });

    const after = await createDerivationCapture({
      state_root: root,
      attempt_id: 'after-backfill',
      current: [
        original,
        interaction({
          id: 'current:older-backfill',
          offset_ms: 1_000,
          caller: programC,
          callee: programA,
        }),
      ],
    });
    const afterResult = await deriveAndPersistObservations({
      database_path: after.database_path,
      attempt_id: after.attempt_id,
      cutoff_at: cutoffAt,
    });
    const beforeReplay = await deriveAndPersistObservations({
      database_path: before.database_path,
      attempt_id: before.attempt_id,
      cutoff_at: cutoffAt,
    });

    expect(findSignal(beforeResult, 'activity', 'queued_message_observations', 'current'))
      .toMatchObject({ measure: { value: 1 } });
    expect(findSignal(afterResult, 'activity', 'queued_message_observations', 'current'))
      .toMatchObject({ measure: { value: 2 } });
    expect(beforeReplay.persistence.reused).toBe(true);
    expect(beforeReplay.artifact).toEqual(beforeResult.artifact);
    expect(afterResult.artifact.observation_input_sha256)
      .not.toBe(beforeResult.artifact.observation_input_sha256);
  }, 15_000);

  test('fails closed before writing signals when the cutoff or source attempt is invalid', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-invalid-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });

    await expect(deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: '2026-08-23T18:05:15.000Z',
    })).rejects.toThrow('cutoff must exactly match');

    const writer = new Database(fixture.database_path);
    try {
      writer.prepare("update source_attempts set disposition = 'failed' where attempt_id = ?")
        .run(fixture.attempt_id);
    } finally {
      writer.close();
    }
    await expect(deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    })).rejects.toThrow('Accepted capture must have disposition captured');

    const reader = new Database(fixture.database_path, { readonly: true });
    try {
      expect(reader.prepare('select count(*) as count from observation_runs').get())
        .toEqual({ count: 0 });
      expect(reader.prepare('select count(*) as count from observation_values').get())
        .toEqual({ count: 0 });
    } finally {
      reader.close();
    }
  });

  test('detects persisted signal metadata that diverges from canonical JSON', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-tamper-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    });
    const writer = new Database(fixture.database_path);
    try {
      writer.prepare("update observation_values set signal_key = 'tampered_metric' limit 1").run();
    } finally {
      writer.close();
    }

    await expect(deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: cutoffAt,
    })).rejects.toThrow('Persisted observation values conflict');
  });
});
