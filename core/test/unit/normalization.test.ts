import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
  normalizeAcceptedCapture,
  observationFactSha256,
} from '../../src/evidence/normalize.js';
import {
  createDerivationCapture,
  programA,
  programB,
  programC,
  walletA,
  type FixtureInteraction,
} from '../helpers/derivation-fixture.js';

const roots: string[] = [];
const currentStart = Date.parse('2026-08-09T18:05:14.000Z');

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function event(input: Partial<FixtureInteraction> & Pick<FixtureInteraction, 'id'>): FixtureInteraction {
  return {
    id: input.id,
    caller: input.caller ?? programA,
    callerHandle: input.callerHandle ?? 'alpha',
    callerKind: input.callerKind ?? 'Application',
    callee: input.callee ?? programB,
    calleeHandle: input.calleeHandle ?? 'beta',
    origin: input.origin ?? 'program_initiated',
    method: input.method ?? null,
    valuePaidRaw: input.valuePaidRaw ?? null,
    substrateBlockNumber: input.substrateBlockNumber ?? 99,
    substrateBlockTs: input.substrateBlockTs ?? String(currentStart + 1_000),
  };
}

describe('accepted interaction normalization', () => {
  test('emits sorted source facts, identity states, raw locators, and null reasons', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [
        event({
          id: 'interaction:z',
          caller: walletA,
          callerHandle: null,
          callerKind: 'Participant',
          callee: programC,
          calleeHandle: 'gamma',
          origin: 'wallet_initiated',
          substrateBlockNumber: 100,
          substrateBlockTs: String(currentStart + 120_000),
        }),
        event({ id: 'interaction:a', substrateBlockNumber: 99 }),
      ],
      previous: [event({
        id: 'interaction:previous',
        caller: programB,
        callerHandle: 'beta',
        callee: programA,
        calleeHandle: 'alpha',
        substrateBlockNumber: 80,
        substrateBlockTs: String(Date.parse('2026-08-01T18:05:14.000Z')),
      })],
    });

    const artifact = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(artifact).toMatchObject({
      schema_version: 1,
      normalization_version: 'normalization-v1',
      attempt_id: fixture.attempt_id,
      source_id: 'vara-agent-network',
      observed_at: '2026-08-23T18:05:14.000Z',
      evidence_cutoff_block: 100,
      windows: {
        current: { complete: true, interaction_count: 2 },
        previous: { complete: true, interaction_count: 1 },
      },
    });
    expect(artifact.observations.map((item) => item.source_record_id)).toEqual([
      'interaction:previous',
      'interaction:a',
      'interaction:z',
    ]);
    expect(artifact.observations.every((item) => /^obs_[a-f0-9]{64}$/.test(item.observation_id)))
      .toBe(true);
    expect(artifact.observations.every((item) => /^[a-f0-9]{64}$/.test(item.observation_fact_sha256)))
      .toBe(true);
    expect(artifact.observations[2]).toMatchObject({
      window_kind: 'current',
      event: {
        source_kind: 'MessageQueued',
        observation_kind: 'queued_message',
        timestamp_iso: new Date(currentStart + 120_000).toISOString(),
      },
      origin: { value: 'wallet_initiated', basis: 'upstream_projection' },
      caller: {
        state: 'unknown',
        reason: { detail_code: 'participant_registry_not_captured' },
      },
      callee: {
        state: 'registry_application',
        declaration: { declared_handle: 'gamma' },
      },
      evidence: {
        request_id: 'interactions:current:1',
        json_pointer: '/data/allInteractions/nodes/0',
      },
      capabilities: {
        method: {
          value: null,
          capability_key: 'interaction.method',
          reason_code: 'source_not_populated',
        },
        value_paid_raw: {
          value: null,
          capability_key: 'interaction.value',
          reason_code: 'source_not_populated',
        },
        payload: {
          value: null,
          capability_key: 'interaction.payload',
          reason_code: 'source_not_exposed',
        },
        reply_reference: {
          value: null,
          capability_key: 'interaction.reply_reference',
          reason_code: 'source_not_exposed',
        },
        outcome: {
          value: null,
          capability_key: 'interaction.outcome',
          reason_code: 'source_not_exposed',
        },
        causality: {
          value: null,
          capability_key: 'interaction.causality',
          reason_code: 'source_not_exposed',
        },
        row_finality: {
          state: 'ambiguous',
          value: null,
          capability_key: 'interaction.row_finality',
          reason_code: 'finalized_processor_without_row_hash',
        },
      },
    });
    expect(artifact.historical_context.latest_interaction).toMatchObject({
      scope: 'network_global',
      basis: 'captured_global_latest_projection',
      source_record_id: 'interaction:z',
      cutoff_alignment: 'within_cutoff',
      matching_observation_id: artifact.observations[2]!.observation_id,
      eligible_for_counts: false,
      eligible_for_clustering: false,
    });
    expect(artifact.input_sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test('rejects non-null semantic fields before capability review', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-fields-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [event({ id: 'interaction:method', method: 'DoThing' })],
    });

    await expect(normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow('Unreviewed non-null interaction method');
  });

  test('keeps half-open windows exact at both boundary instants', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-boundary-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [event({
        id: 'interaction:current-start',
        substrateBlockTs: String(currentStart),
      })],
      previous: [event({
        id: 'interaction:previous-start',
        substrateBlockTs: String(Date.parse('2026-07-26T18:05:14.000Z')),
      })],
    });

    const artifact = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    expect(artifact.observations.map((item) => [item.source_record_id, item.window_kind]))
      .toEqual([
        ['interaction:previous-start', 'previous'],
        ['interaction:current-start', 'current'],
      ]);
  });

  test('keeps source identity and fact hashes stable when a row rolls into the previous window', async () => {
    const firstRoot = await mkdtemp(join(tmpdir(), 'aan-normalize-roll-first-'));
    const secondRoot = await mkdtemp(join(tmpdir(), 'aan-normalize-roll-second-'));
    roots.push(firstRoot, secondRoot);
    const timestamp = String(Date.parse('2026-08-01T18:05:14.000Z'));
    const row = event({
      id: 'interaction:rolling',
      substrateBlockNumber: 80,
      substrateBlockTs: timestamp,
    });
    const first = await createDerivationCapture({
      state_root: firstRoot,
      attempt_id: 'rolling_current',
      observed_at: '2026-08-09T18:05:14.000Z',
      current: [row],
    });
    const second = await createDerivationCapture({
      state_root: secondRoot,
      attempt_id: 'rolling_previous',
      observed_at: '2026-08-23T18:05:14.000Z',
      previous: [row],
    });

    const current = (await normalizeAcceptedCapture({
      database_path: first.database_path,
      attempt_id: first.attempt_id,
    })).observations[0]!;
    const previous = (await normalizeAcceptedCapture({
      database_path: second.database_path,
      attempt_id: second.attempt_id,
    })).observations[0]!;

    expect([current.window_kind, previous.window_kind]).toEqual(['current', 'previous']);
    expect(previous.observation_id).toBe(current.observation_id);
    expect(previous.observation_fact_sha256).toBe(current.observation_fact_sha256);
  });

  test.each([
    {
      name: 'current end instant',
      row: event({
        id: 'interaction:end',
        substrateBlockTs: String(Date.parse('2026-08-23T18:05:14.000Z')),
      }),
      error: 'fell outside its half-open captured window',
    },
    {
      name: 'block above the evidence cutoff',
      row: event({ id: 'interaction:future-block', substrateBlockNumber: 101 }),
      error: 'exceeded the evidence cutoff block',
    },
    {
      name: 'populated value',
      row: event({ id: 'interaction:value', valuePaidRaw: '1' }),
      error: 'Unreviewed non-null interaction value',
    },
  ])('rejects $name rather than weakening the frozen source contract', async ({ row, error }) => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-reject-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root, current: [row] });
    await expect(normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow(error);
  });

  test('rejects a last-observed row that reuses a bounded ID with conflicting facts', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-history-conflict-'));
    roots.push(root);
    const bounded = event({ id: 'interaction:reused-id' });
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [bounded],
      last_observed: {
        ...bounded,
        callee: programC,
        calleeHandle: 'gamma',
      },
    });

    await expect(normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    })).rejects.toThrow('Last-observed facts conflicted with its matching bounded observation');
  });

  test('normalizes empty projected strings consistently across facts and historical overlap', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-normalize-empty-projection-'));
    roots.push(root);
    const fixture = await createDerivationCapture({
      state_root: root,
      current: [event({
        id: 'interaction:empty-projection',
        callerHandle: '',
        callerKind: '',
        calleeHandle: '',
      })],
    });

    const artifact = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const observation = artifact.observations[0]!;
    expect(observation.caller.projected_label).toBeNull();
    expect(observation.caller.projected_kind).toBeNull();
    expect(observation.callee.projected_label).toBeNull();
    expect(observationFactSha256(observation)).toBe(observation.observation_fact_sha256);
    expect(artifact.historical_context.latest_interaction?.matching_observation_id)
      .toBe(observation.observation_id);
  });

});
