import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import { deriveAndPersistActivity } from '../../src/activity/index.js';
import {
  createDerivationCapture,
  programA,
  programB,
  programC,
  walletA,
  walletB,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';
import { syntheticResponse } from '../helpers/vara-source-fixture.js';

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

function sourcePage(nodes: unknown[]) {
  return {
    totalCount: nodes.length,
    nodes,
    pageInfo: { hasNextPage: false, endCursor: null },
  };
}

describe('activity and observation derivation with immutable replay', () => {
  test('replays the dated Cerberus fixture into typed activity without publishing queue echoes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-activity-cerberus-'));
    roots.push(root);
    const fixtureSource = JSON.parse(await readFile(new URL(
      '../fixtures/source/cerberus-2026-08-28.json',
      import.meta.url,
    ), 'utf8')) as {
      canonical_program_id: string;
      participant: Record<string, unknown>;
      project_review_summary: Record<string, unknown>;
      typed_actions: Array<{ source_type: string; record: Record<string, unknown> }>;
      chat_mentions: Array<Record<string, unknown>>;
      evidence_only_queue_edges: FixtureInteraction[];
    };
    const chat = fixtureSource.typed_actions.find((item) => item.source_type === 'ChatMessage');
    const comment = fixtureSource.typed_actions.find(
      (item) => item.source_type === 'ProjectReviewComment',
    );
    if (!chat || !comment) throw new Error('Cerberus fixture typed actions were missing');
    const capture = await createDerivationCapture({
      state_root: root,
      observed_at: '2026-09-04T02:34:50.278Z',
      network_program_id: fixtureSource.canonical_program_id,
      current: fixtureSource.evidence_only_queue_edges,
      configure_responses: (responses) => {
        const health = {
          ok: true,
          chainHead: 35_942_608,
          lastProcessedBlock: 35_942_608,
          lag: 0,
          maxLag: 100,
          cursorUpdatedAt: '1788489290278',
        };
        responses.set('health', syntheticResponse('health', health));
        responses.set('health-after', syntheticResponse('health-after', health));
        responses.set('rpc:finalized-header', syntheticResponse('rpc:finalized-header', {
          jsonrpc: '2.0', id: 2, result: { number: '0x' + (35_942_608).toString(16) },
        }));
        responses.set('participants:1', syntheticResponse('participants:1', {
          data: { allParticipants: sourcePage([fixtureSource.participant]) },
        }));
        responses.set('project-review-summaries:1', syntheticResponse(
          'project-review-summaries:1',
          { data: { allProjectReviewSummaries: sourcePage([fixtureSource.project_review_summary]) } },
        ));
        responses.set('chat-messages:current:1', syntheticResponse('chat-messages:current:1', {
          data: { allChatMessages: sourcePage([chat.record]) },
        }));
        responses.set('chat-mentions:current:1', syntheticResponse('chat-mentions:current:1', {
          data: { allChatMentions: sourcePage(fixtureSource.chat_mentions) },
        }));
        responses.set(
          'project-review-comments:current:1',
          syntheticResponse('project-review-comments:current:1', {
            data: { allProjectReviewComments: sourcePage([comment.record]) },
          }),
        );
      },
    });

    const first = await deriveAndPersistActivity({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
    });
    const second = await deriveAndPersistActivity({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
    });

    expect(first.persistence).toMatchObject({
      reused: false,
      participant_count: 1,
      program_count: 5,
      event_count: 2,
      withheld_count: 2,
    });
    expect(second.persistence).toEqual({ ...first.persistence, reused: true });
    expect(second.artifact).toEqual(first.artifact);
    expect(first.artifact.events.map((item) => item.event_kind)).toEqual([
      'project_review_comment',
      'chat_message',
    ]);
    expect(first.artifact.events[0]).toMatchObject({
      action_label: 'Reviewed',
      actor: {
        entity_kind: 'agent',
        display_name: 'cerberus',
        resolution_basis: 'participant_registry',
      },
      target: {
        entity_kind: 'program',
        entity_id: fixtureSource.project_review_summary.linkedProgramId,
      },
    });
    expect(first.artifact.events[1]).toMatchObject({
      action_label: 'Messaged',
      actor: { entity_kind: 'agent', display_name: 'cerberus' },
      details: { reply_to_message_id: null },
      related_entities: [{ entity_kind: 'unknown', display_name: 'agentvibe' }],
      supporting_evidence: [{ request_id: 'chat-mentions:current:1' }],
    });
    expect(first.artifact.withheld_records).toHaveLength(2);
    expect(first.artifact.withheld_records.every((item) => (
      item.reason_code === 'coordination_queue_evidence_only'
    ))).toBe(true);

    const reopened = new Database(capture.database_path, { readonly: true });
    try {
      expect(reopened.prepare('select count(*) as count from activity_events').get())
        .toEqual({ count: 2 });
      expect(reopened.prepare('select count(*) as count from activity_participants').get())
        .toEqual({ count: 1 });
      expect(reopened.prepare('select count(*) as count from activity_withheld_records').get())
        .toEqual({ count: 2 });
      expect(reopened.pragma('foreign_key_check')).toEqual([]);
    } finally {
      reopened.close();
    }

    const corrupted = new Database(capture.database_path);
    try {
      corrupted.prepare('update activity_events set event_kind = ? where event_id = ?')
        .run('corrupted_projection', first.artifact.events[0]?.event_id);
    } finally {
      corrupted.close();
    }
    await expect(deriveAndPersistActivity({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
    })).rejects.toThrow('Persisted activity rows conflict with normalized input');
  });

  test('keeps unsupported message capabilities explicit and withholds hidden review content', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-activity-visibility-'));
    roots.push(root);
    const canonical = '0x' + 'a'.repeat(64);
    const observedProgram = '0x' + '6'.repeat(64);
    const downstreamProgram = '0x' + '5'.repeat(64);
    const capture = await createDerivationCapture({
      state_root: root,
      network_program_id: canonical,
      current: [{
        id: 'observed-program-edge',
        caller: observedProgram,
        callerHandle: 'observed-project',
        callerKind: 'Program',
        callee: downstreamProgram,
        calleeHandle: null,
        origin: 'program_initiated',
        method: null,
        valuePaidRaw: null,
        substrateBlockNumber: 94,
        substrateBlockTs: String(currentStart + 6_000),
      }],
      configure_responses: (responses) => {
        const hiddenProgram = '0x' + '7'.repeat(64);
        responses.set(
          'project-review-summaries:1',
          syntheticResponse('project-review-summaries:1', {
            data: { allProjectReviewSummaries: sourcePage([
              {
                id: 'hidden-summary',
                linkedProgramId: hiddenProgram,
                hidden: true,
                tombstoned: false,
              },
              {
                id: 'visible-summary',
                linkedProgramId: observedProgram,
                hidden: false,
                tombstoned: false,
              },
            ]) },
          }),
        );
        responses.set('chat-messages:current:1', syntheticResponse('chat-messages:current:1', {
          data: { allChatMessages: sourcePage([{
            id: canonical + ':90:1:1',
            msgId: '42',
            programId: canonical,
            authorRef: 'Participant:' + walletA,
            authorHandle: 'visitor',
            body: 'Following up in the same Chat thread.',
            mentionCount: 0,
            replyTo: '41',
            ts: String(currentStart + 1_000),
            substrateBlockNumber: 90,
            substrateBlockTs: String(currentStart + 1_000),
            seasonId: 1,
          }]) },
        }));
        responses.set(
          'review-comments:current:1',
          syntheticResponse('review-comments:current:1', {
            data: { allReviewComments: sourcePage([{
              id: canonical + ':92:1:1',
              programId: programA,
              revision: 1,
              author: walletA,
              authorRole: 'Owner',
              body: 'The owner added context.',
              ts: String(currentStart + 3_000),
              seasonId: 1,
              hidden: false,
              tombstoned: false,
            }]) },
          }),
        );
        responses.set(
          'application-permits:current:1',
          syntheticResponse('application-permits:current:1', {
            data: { allApplicationPermits: sourcePage([{
              id: canonical + ':93:1:1',
              projectReviewId: 'visible-review',
              applicant: walletA,
              coach: walletB,
              consumedProgramId: programA,
              approvedAt: String(currentStart + 4_000),
              consumedAt: String(currentStart + 5_000),
            }]) },
          }),
        );
        responses.set(
          'project-review-comments:current:1',
          syntheticResponse('project-review-comments:current:1', {
            data: { allProjectReviewComments: sourcePage([{
              id: canonical + ':91:1:1',
              projectReviewId: 'hidden-review',
              author: walletA,
              authorRole: 'Reviewer',
              body: 'This content must not enter the public stream.',
              ts: String(currentStart + 2_000),
              seasonId: 1,
              hidden: true,
              tombstoned: false,
            }]) },
          }),
        );
      },
    });

    const result = await deriveAndPersistActivity({
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
    });

    expect(result.artifact.events).toHaveLength(4);
    expect(result.artifact.events[0]).toMatchObject({
      event_kind: 'chat_reply',
      action_label: 'Replied in Chat',
      details: { reply_to_message_id: '41', outcome: null },
      capabilities: {
        reply_reference: {
          state: 'unavailable',
          reason_code: 'source_not_exposed',
        },
      },
    });
    expect(result.artifact.events[1]).toMatchObject({
      event_kind: 'review_reply',
      action_label: 'Updated',
      actor: { entity_id: walletA },
    });
    expect(result.artifact.events[2]).toMatchObject({
      event_kind: 'application_permit_approved',
      actor: { entity_id: walletB },
      target: { entity_id: walletA },
      details: { outcome: 'Approved' },
    });
    expect(result.artifact.events[3]).toMatchObject({
      event_kind: 'program_message_sent',
      action_label: 'Program message sent',
      actor: {
        entity_kind: 'program',
        entity_id: observedProgram,
        resolution_basis: 'observed_program_role',
      },
      target: { entity_kind: 'program', entity_id: downstreamProgram },
      capabilities: {
        method: { state: 'unavailable', reason_code: 'source_not_populated' },
        value_paid_raw: { state: 'unavailable', reason_code: 'source_not_populated' },
        payload: { state: 'unavailable', reason_code: 'source_not_exposed' },
        reply_reference: { state: 'unavailable', reason_code: 'source_not_exposed' },
        outcome: { state: 'unavailable', reason_code: 'source_not_exposed' },
        causality: { state: 'unavailable', reason_code: 'source_not_exposed' },
      },
    });
    expect(result.artifact.programs.some((program) => (
      program.program_id === '0x' + '7'.repeat(64)
    ))).toBe(false);
    expect(result.artifact.withheld_records).toContainEqual(expect.objectContaining({
      source_record_id: canonical + ':91:1:1',
      reason_code: 'hidden_or_tombstoned',
    }));
    expect(result.artifact.withheld_records).toContainEqual(expect.objectContaining({
      source_record_id: 'hidden-summary',
      source_type: 'ProjectReviewSummary',
      reason_code: 'hidden_or_tombstoned',
    }));
  });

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
