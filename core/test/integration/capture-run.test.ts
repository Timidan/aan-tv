import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp } from 'node:fs/promises';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import {
  CaptureRejectedError,
  SourceTransportError,
  captureEvidence,
  openAcceptedCapture,
  recoverCaptures,
  replayEvidence,
  verifyRawCapture,
} from '../../src/capture/index.js';
import { writeChecksumInventory } from '../../src/capture/files.js';
import {
  SyntheticVaraAdapter,
  fixtureSourceConfig,
  healthyActiveResponses,
  healthyQuietResponses,
  syntheticResponse,
} from '../helpers/vara-source-fixture.js';

const temporaryRoots: string[] = [];

afterEach(async () => {
  const { rm } = await import('node:fs/promises');
  await Promise.all(temporaryRoots.splice(0).map((path) => rm(path, {
    recursive: true,
    force: true,
  })));
});

describe('evidence capture', () => {
  test('commits original bytes, SQLite state, quiet status, and exact offline replay', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-'));
    temporaryRoots.push(stateRoot);
    const adapter = new SyntheticVaraAdapter();

    const result = await captureEvidence({
      adapter,
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-window-1',
      attempt_id: () => 'attempt_01',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    expect(result.reused).toBe(false);
    expect(result.attempt.disposition).toBe('captured');
    expect(result.report.activity_state).toBe('quiet');
    expect(result.status).toMatchObject({
      attempt_id: 'attempt_01',
      state: 'quiet',
      current_publication_id: null,
      publication_evidence_cutoff_block: null,
    });
    expect(result.status).not.toHaveProperty('activity_count');
    await expect(verifyRawCapture(result.raw_path)).resolves.toEqual({ valid: true });

    const manifest = JSON.parse(
      await readFile(join(result.raw_path, 'requests.json'), 'utf8'),
    ) as { exchanges: Array<{ request_id: string; response_body_path: string }> };
    expect(manifest.exchanges.map((item) => item.request_id)).toContain('health-after');
    const healthExchange = manifest.exchanges.find((item) => item.request_id === 'health');
    expect(healthExchange).toBeDefined();
    const capturedHealth = await readFile(join(result.raw_path, healthExchange!.response_body_path));
    expect(capturedHealth).toEqual(Buffer.from(adapter.responses.get('health')!.body));

    const replay = await replayEvidence({ raw_path: result.raw_path });
    expect(replay.report).toEqual(result.report);
    expect(replay.health_after).toEqual(result.health_after);
    expect(JSON.parse(await readFile(join(result.raw_path, 'run-context.json'), 'utf8')))
      .toMatchObject({ query_set_sha256: result.report.query_set_sha256 });

    const database = new Database(join(stateRoot, 'aan-tv.sqlite'), { readonly: true });
    try {
      expect(database.pragma('user_version', { simple: true })).toBe(14);
      expect(database.pragma('journal_mode', { simple: true })).toBe('wal');
      expect(database.prepare(
        'select disposition from source_attempts where attempt_id = ?',
      ).get('attempt_01')).toEqual({ disposition: 'captured' });
    } finally {
      database.close();
    }

    const duplicate = await captureEvidence({
      adapter: {
        request: async () => {
          throw new Error('duplicate capture must not touch the source');
        },
      },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-window-1',
      attempt_id: () => 'attempt_02',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    expect(duplicate.reused).toBe(true);
    expect(duplicate.attempt.attempt_id).toBe('attempt_01');
  });

  test('accepts a complete active capture without turning activity into a status metric', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-active-'));
    temporaryRoots.push(stateRoot);

    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(healthyActiveResponses()),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-active-window',
      attempt_id: () => 'attempt_active',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    expect(result.report.activity_state).toBe('active');
    expect(result.status).toMatchObject({ state: 'healthy' });
    expect(result.status).not.toHaveProperty('activity_count');
  });

  test('withholds schema drift, keeps partial bytes, and preserves the publication clock', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-drift-'));
    temporaryRoots.push(stateRoot);
    await mkdir(join(stateRoot, 'operations'), { recursive: true });
    await writeFile(join(stateRoot, 'operations', 'status.json'), JSON.stringify({
      schema_version: 1,
      observed_at: '2026-08-22T18:05:14.000Z',
      attempt_id: 'prior-attempt',
      state: 'healthy',
      reason_codes: ['capture_complete'],
      indexer_head: 90,
      finalized_head: 90,
      current_publication_id: 'publication-01',
      publication_evidence_cutoff_block: 88,
    }));
    const responses = healthyQuietResponses();
    responses.set('schema', syntheticResponse('schema', {
      data: {
        application: { fields: [
          { name: 'id', type: { kind: 'SCALAR', name: 'String', ofType: null } },
          { name: 'handle', type: { kind: 'SCALAR', name: 'String', ofType: null } },
        ] },
        interaction: { fields: [] },
        pageInfo: { fields: [] },
      },
    }));

    let rejection: CaptureRejectedError | undefined;
    try {
      await captureEvidence({
        adapter: new SyntheticVaraAdapter(responses),
        config: fixtureSourceConfig,
        state_root: stateRoot,
        idempotency_key: 'fixture-drift-window',
        attempt_id: () => 'attempt_drift',
        now: () => new Date('2026-08-23T18:05:14.000Z'),
      });
    } catch (error) {
      if (error instanceof CaptureRejectedError) rejection = error;
      else throw error;
    }

    expect(rejection?.result.attempt).toMatchObject({
      disposition: 'withheld',
      reason_codes: ['schema_incompatible'],
    });
    expect(rejection?.result.report).toBeNull();
    await expect(verifyRawCapture(rejection!.result.raw_path)).resolves.toEqual({ valid: true });
    expect(rejection?.result.status).toMatchObject({
      state: 'degraded',
      current_publication_id: 'publication-01',
      publication_evidence_cutoff_block: 88,
    });
    const manifest = JSON.parse(await readFile(
      join(rejection!.result.raw_path, 'requests.json'),
      'utf8',
    )) as { exchanges: Array<{ request_id: string }> };
    expect(manifest.exchanges.map((exchange) => exchange.request_id)).toContain('schema');
    expect(manifest.exchanges.map((exchange) => exchange.request_id)).toContain('health-after');
  });

  test('fails closed before source access when the existing publication clock is corrupt', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-clock-'));
    temporaryRoots.push(stateRoot);
    await mkdir(join(stateRoot, 'operations'), { recursive: true });
    const statusPath = join(stateRoot, 'operations', 'status.json');
    await writeFile(statusPath, '{"current_publication_id":"would-be-erased"}\n');
    let sourceCalls = 0;

    await expect(captureEvidence({
      adapter: { request: async () => {
        sourceCalls += 1;
        throw new Error('source must not be touched');
      } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-corrupt-clock',
      attempt_id: () => 'attempt_corrupt_clock',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toThrow('Operational status failed its public contract');
    expect(sourceCalls).toBe(0);
    expect(await readFile(statusPath, 'utf8')).toBe(
      '{"current_publication_id":"would-be-erased"}\n',
    );
  });

  test('withholds a degraded source instead of publishing a quiet zero', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-degraded-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('health', syntheticResponse('health', {
      ok: true,
      chainHead: 400,
      lastProcessedBlock: 100,
      lag: 300,
      maxLag: 100,
      cursorUpdatedAt: '1787508833942',
    }));

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-degraded-window',
      attempt_id: () => 'attempt_degraded',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      name: 'CaptureRejectedError',
      result: {
        attempt: { disposition: 'withheld' },
        status: { state: 'degraded' },
      },
    });
  });

  test('withholds a stale source cursor under the configured freshness policy', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-stale-'));
    temporaryRoots.push(stateRoot);

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: { ...fixtureSourceConfig, max_cursor_age_ms: 1_000 },
      state_root: stateRoot,
      idempotency_key: 'fixture-stale-window',
      attempt_id: () => 'attempt_stale',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: {
          disposition: 'withheld',
          reason_codes: ['source_health_degraded'],
        },
        status: { state: 'degraded' },
      },
    });
  });

  test('withholds an incomplete page traversal and preserves the partial responses', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-partial-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('registry:1', syntheticResponse('registry:1', {
      data: {
        allApplications: {
          totalCount: 3,
          nodes: [
            { id: '0x01', handle: 'one', status: 'Submitted' },
            { id: '0x02', handle: 'two', status: 'Live' },
          ],
          pageInfo: { hasNextPage: false, endCursor: null },
        },
      },
    }));

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-partial-window',
      attempt_id: () => 'attempt_partial',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: {
          disposition: 'withheld',
          reason_codes: ['pagination_incomplete'],
        },
        status: { state: 'degraded' },
      },
    });
    const rawPath = join(stateRoot, 'raw', 'attempt_partial');
    await expect(verifyRawCapture(rawPath)).resolves.toEqual({ valid: true });
    const manifest = JSON.parse(await readFile(join(rawPath, 'requests.json'), 'utf8')) as {
      exchanges: Array<{ request_id: string }>;
    };
    expect(manifest.exchanges.map((exchange) => exchange.request_id)).toEqual(
      expect.arrayContaining(['registry:1', 'health-after']),
    );
    await expect(captureEvidence({
      adapter: { request: async () => { throw new Error('withheld retry must remain offline'); } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-partial-window',
      attempt_id: () => 'not_used',
      now: () => new Date('2026-08-23T18:05:15.000Z'),
    })).rejects.toMatchObject({
      result: {
        reused: true,
        attempt: { attempt_id: 'attempt_partial', disposition: 'withheld' },
      },
    });
  });

  test('records a terminal unavailable attempt for a transport failure', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-unavailable-'));
    temporaryRoots.push(stateRoot);
    const delegate = new SyntheticVaraAdapter();

    await expect(captureEvidence({
      adapter: {
        request: async (request) => {
          if (request.request_id === 'health') {
            throw new SourceTransportError('health', 'fixture source offline');
          }
          return delegate.request(request);
        },
      },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-unavailable-window',
      attempt_id: () => 'attempt_unavailable',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: {
          disposition: 'failed',
          reason_codes: ['source_transport_error'],
        },
        status: { state: 'unavailable' },
      },
    });

    const database = new Database(join(stateRoot, 'aan-tv.sqlite'), { readonly: true });
    try {
      expect(database.prepare(
        'select disposition from source_attempts where attempt_id = ?',
      ).get('attempt_unavailable')).toEqual({ disposition: 'failed' });
    } finally {
      database.close();
    }
  });

  test('records exhausted upstream HTTP failures as unavailable', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-http-unavailable-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('health', {
      ...syntheticResponse('health', { ok: false }),
      status: 503,
      transport_attempts: 3,
    });

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-http-unavailable-window',
      attempt_id: () => 'attempt_http_unavailable',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: {
          disposition: 'failed',
          reason_codes: ['source_unavailable'],
        },
        status: { state: 'unavailable' },
      },
    });
  });

  test('distinguishes a GraphQL query failure from incomplete pagination', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-query-error-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('interactions:current:1', syntheticResponse('interactions:current:1', {
      errors: [{ message: 'upstream query execution failed' }],
      data: null,
    }));

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-query-error-window',
      attempt_id: () => 'attempt_query_error',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: {
          disposition: 'withheld',
          reason_codes: ['source_query_error'],
        },
        status: { state: 'degraded' },
      },
    });
  });

  test('withholds when the after-capture cursor regresses', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-regression-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('health-after', syntheticResponse('health-after', {
      ok: true,
      chainHead: 100,
      lastProcessedBlock: 90,
      lag: 10,
      maxLag: 100,
      cursorUpdatedAt: '1787508839942',
    }));

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-regressed-window',
      attempt_id: () => 'attempt_regressed',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        attempt: { reason_codes: ['source_cursor_regressed'] },
        status: { state: 'degraded' },
      },
    });
  });

  test('recovers an interruption after raw commit without touching the source', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-recover-'));
    temporaryRoots.push(stateRoot);

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-interrupted-window',
      attempt_id: () => 'attempt_interrupted',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === 'after_raw_commit') throw new Error('simulated process interruption');
      },
    })).rejects.toThrow('simulated process interruption');

    const before = new Database(join(stateRoot, 'aan-tv.sqlite'), { readonly: true });
    try {
      expect(before.pragma('user_version', { simple: true })).toBe(14);
      expect(before.prepare(
        'select disposition from source_attempts where attempt_id = ?',
      ).get('attempt_interrupted')).toEqual({ disposition: 'running' });
    } finally {
      before.close();
    }

    const recovery = await recoverCaptures({ state_root: stateRoot });
    expect(recovery.recovered_attempt_ids).toEqual(['attempt_interrupted']);
    const after = new Database(join(stateRoot, 'aan-tv.sqlite'), { readonly: true });
    try {
      expect(after.pragma('user_version', { simple: true })).toBe(14);
      expect(after.prepare('select version, name from schema_migrations order by version').all())
        .toEqual([
          { version: 1, name: 'capture-foundation' },
          { version: 2, name: 'normalized-traces' },
          { version: 3, name: 'signal-observations' },
          { version: 4, name: 'deterministic-explanations' },
          { version: 5, name: 'immutable-publications' },
          { version: 6, name: 'editorial-corrections' },
          { version: 7, name: 'dispute-projection' },
          { version: 8, name: 'activity-events' },
          { version: 9, name: 'publication-activity-artifact' },
          { version: 10, name: 'explorer-captures' },
          { version: 11, name: 'chain-evidence' },
        { version: 12, name: 'capture-disputes' },
        { version: 13, name: 'chain-calls' },
        { version: 14, name: 'explorer-editions' },
        ]);
    } finally {
      after.close();
    }
    const duplicate = await captureEvidence({
      adapter: { request: async () => { throw new Error('must remain offline'); } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-interrupted-window',
      attempt_id: () => 'not_used',
      now: () => new Date('2026-08-23T18:05:15.000Z'),
    });
    expect(duplicate).toMatchObject({ reused: true, attempt: { disposition: 'captured' } });
  });

  test('recovers the explicitly configured database instead of creating a default one', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-custom-db-'));
    temporaryRoots.push(stateRoot);
    const databasePath = join(stateRoot, 'custom.db');

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      database_path: databasePath,
      idempotency_key: 'fixture-custom-database-window',
      attempt_id: () => 'attempt_custom_database',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === 'after_raw_commit') throw new Error('custom database interruption');
      },
    })).rejects.toThrow('custom database interruption');

    await expect(recoverCaptures({
      state_root: stateRoot,
      database_path: databasePath,
    })).resolves.toMatchObject({
      recovered_attempt_ids: ['attempt_custom_database'],
      unresolved_attempt_ids: [],
    });
    await expect(readFile(join(stateRoot, 'aan-tv.sqlite'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  test('recovery fails loudly instead of creating a missing database', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-missing-db-'));
    temporaryRoots.push(stateRoot);

    await expect(recoverCaptures({ state_root: stateRoot })).rejects.toThrow(
      'Evidence database does not exist',
    );
    await expect(readFile(join(stateRoot, 'aan-tv.sqlite'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  test.each([
    'before_raw_commit',
    'after_db_commit',
    'after_status_commit',
  ] as const)('converges after an interruption at %s', async (boundary) => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-boundary-'));
    temporaryRoots.push(stateRoot);
    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-boundary-' + boundary,
      attempt_id: () => 'attempt_' + boundary,
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === boundary) throw new Error('interrupted at ' + boundary);
      },
    })).rejects.toThrow('interrupted at ' + boundary);

    const recovery = await recoverCaptures({ state_root: stateRoot });
    expect(recovery.unresolved_attempt_ids).toEqual([]);
    const duplicate = await captureEvidence({
      adapter: { request: async () => { throw new Error('recovery must remain offline'); } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-boundary-' + boundary,
      attempt_id: () => 'not_used',
      now: () => new Date('2026-08-23T18:05:15.000Z'),
    });
    expect(duplicate).toMatchObject({ reused: true, attempt: { disposition: 'captured' } });
  });

  test.each([
    { boundary: 'before_raw_commit', artifact: 'staging' },
    { boundary: 'after_raw_commit', artifact: 'raw' },
  ] as const)('does not take over a fresh complete $artifact artifact', async ({ boundary }) => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-fresh-lease-'));
    temporaryRoots.push(stateRoot);
    const attemptId = 'attempt_fresh_' + boundary;
    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-fresh-' + boundary,
      attempt_id: () => attemptId,
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === boundary) throw new Error('fresh lease fixture interruption');
      },
    })).rejects.toThrow('fresh lease fixture interruption');

    await expect(recoverCaptures({
      state_root: stateRoot,
      now: () => new Date('2026-08-23T18:06:14.000Z'),
      stale_after_ms: 5 * 60_000,
    })).resolves.toMatchObject({
      recovered_attempt_ids: [],
      unresolved_attempt_ids: [attemptId],
      recovery_errors: [],
    });

    await expect(recoverCaptures({
      state_root: stateRoot,
      now: () => new Date('2026-08-23T18:11:14.000Z'),
      stale_after_ms: 5 * 60_000,
    })).resolves.toMatchObject({
      recovered_attempt_ids: [attemptId],
      unresolved_attempt_ids: [],
      recovery_errors: [],
    });
  });

  test('terminalizes a stale mid-write attempt while retaining its partial bytes', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-mid-write-'));
    temporaryRoots.push(stateRoot);

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-mid-write-window',
      attempt_id: () => 'attempt_mid_write',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === 'during_artifact_commit') {
          throw new Error('simulated interruption during artifact commit');
        }
      },
    })).rejects.toThrow('simulated interruption during artifact commit');

    const freshRecovery = await recoverCaptures({
      state_root: stateRoot,
      now: () => new Date('2026-08-23T18:06:14.000Z'),
      stale_after_ms: 5 * 60_000,
    });
    expect(freshRecovery).toMatchObject({
      recovered_attempt_ids: [],
      unresolved_attempt_ids: ['attempt_mid_write'],
      recovery_errors: [],
    });

    const recovery = await recoverCaptures({
      state_root: stateRoot,
      now: () => new Date('2026-08-23T18:20:14.000Z'),
      stale_after_ms: 5 * 60_000,
    });
    expect(recovery).toMatchObject({
      recovered_attempt_ids: ['attempt_mid_write'],
      unresolved_attempt_ids: [],
    });

    const interrupted = await readdir(join(stateRoot, 'interrupted'));
    expect(interrupted).toEqual(['attempt_mid_write.partial']);
    await expect(readFile(join(
      stateRoot,
      'interrupted',
      'attempt_mid_write.partial',
      'responses',
      '0001-health.body',
    ))).resolves.toEqual(Buffer.from(healthyQuietResponses().get('health')!.body));

    const rawPath = join(stateRoot, 'raw', 'attempt_mid_write');
    await expect(verifyRawCapture(rawPath)).resolves.toEqual({ valid: true });
    expect(JSON.parse(await readFile(join(rawPath, 'attempt.json'), 'utf8'))).toMatchObject({
      disposition: 'failed',
      reason_codes: ['capture_interrupted'],
    });
    expect(JSON.parse(await readFile(join(rawPath, 'recovery.json'), 'utf8'))).toMatchObject({
      reason_code: 'capture_interrupted',
      retained_paths: [join(stateRoot, 'interrupted', 'attempt_mid_write.partial')],
    });

    let sourceCalls = 0;
    await expect(captureEvidence({
      adapter: { request: async () => {
        sourceCalls += 1;
        throw new Error('terminal retry must remain offline');
      } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-mid-write-window',
      attempt_id: () => 'not_used',
      now: () => new Date('2026-08-23T18:21:14.000Z'),
    })).rejects.toMatchObject({
      result: {
        reused: true,
        attempt: {
          attempt_id: 'attempt_mid_write',
          disposition: 'failed',
          reason_codes: ['capture_interrupted'],
        },
      },
    });
    expect(sourceCalls).toBe(0);
  });

  test('continues the recovery sweep when one running attempt is malformed', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-recovery-isolation-'));
    temporaryRoots.push(stateRoot);

    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-malformed-running',
      attempt_id: () => 'attempt_malformed_running',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
      failpoint: (stage) => {
        if (stage === 'during_artifact_commit') throw new Error('malformed fixture interruption');
      },
    })).rejects.toThrow('malformed fixture interruption');
    await expect(captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-recoverable-running',
      attempt_id: () => 'attempt_recoverable_running',
      now: () => new Date('2026-08-23T18:05:15.000Z'),
      failpoint: (stage) => {
        if (stage === 'after_raw_commit') throw new Error('recoverable fixture interruption');
      },
    })).rejects.toThrow('recoverable fixture interruption');

    const database = new Database(join(stateRoot, 'aan-tv.sqlite'));
    database.prepare('update source_attempts set updated_at = ? where attempt_id = ?').run(
      'invalid-timestamp',
      'attempt_malformed_running',
    );
    database.close();

    const recovery = await recoverCaptures({
      state_root: stateRoot,
      now: () => new Date('2026-08-23T18:30:14.000Z'),
      stale_after_ms: 5 * 60_000,
    });
    expect(recovery).toMatchObject({
      recovered_attempt_ids: ['attempt_recoverable_running'],
      unresolved_attempt_ids: ['attempt_malformed_running'],
      recovery_errors: [{
        attempt_id: 'attempt_malformed_running',
        message: expect.stringContaining('invalid lease timestamp'),
      }],
      projected_attempt_id: 'attempt_recoverable_running',
    });
  });

  test('isolates a corrupt terminal artifact and projects the next valid status', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-projection-isolation-'));
    temporaryRoots.push(stateRoot);
    const valid = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-valid-terminal',
      attempt_id: () => 'attempt_valid_terminal',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    const corrupt = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-corrupt-terminal',
      attempt_id: () => 'attempt_corrupt_terminal',
      now: () => new Date('2026-08-23T18:06:14.000Z'),
    });
    await writeFile(join(corrupt.raw_path, 'probe-report.json'), '{}\n');
    await unlink(join(stateRoot, 'operations', 'status.json'));

    await expect(recoverCaptures({ state_root: stateRoot })).resolves.toMatchObject({
      recovered_attempt_ids: [],
      unresolved_attempt_ids: [],
      recovery_errors: [],
      projection_errors: [{
        attempt_id: 'attempt_corrupt_terminal',
        message: expect.stringContaining('Checksum mismatch'),
      }],
      projected_attempt_id: valid.attempt.attempt_id,
    });
  });

  test('rejects replay under a different query set with an explicit reason', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-query-pin-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-query-pin-window',
      attempt_id: () => 'attempt_query_pin',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    const contextPath = join(result.raw_path, 'run-context.json');
    const context = JSON.parse(await readFile(contextPath, 'utf8')) as {
      query_set_sha256: string;
    };
    context.query_set_sha256 = '0'.repeat(64);
    await unlink(contextPath);
    await writeFile(contextPath, JSON.stringify(context, null, 2) + '\n');
    await unlink(join(result.raw_path, 'checksums.json'));
    await writeChecksumInventory(result.raw_path);

    await expect(replayEvidence({ raw_path: result.raw_path })).rejects.toThrow(
      'Replay query set does not match the captured query set',
    );
  });

  test('rejects replay when the captured query-set pin is missing', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-query-pin-missing-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-query-pin-missing-window',
      attempt_id: () => 'attempt_query_pin_missing',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    const contextPath = join(result.raw_path, 'run-context.json');
    const context = JSON.parse(await readFile(contextPath, 'utf8')) as Record<string, unknown>;
    delete context.query_set_sha256;
    await unlink(contextPath);
    await writeFile(contextPath, JSON.stringify(context, null, 2) + '\n');
    await unlink(join(result.raw_path, 'checksums.json'));
    await writeChecksumInventory(result.raw_path);

    await expect(replayEvidence({ raw_path: result.raw_path })).rejects.toThrow(
      'Replay query set does not match the captured query set',
    );
  });

  test('rejects a capture whose committed bytes were changed', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-tamper-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-tamper-window',
      attempt_id: () => 'attempt_tamper',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    await writeFile(join(result.raw_path, 'probe-report.json'), '{}\n');
    await expect(verifyRawCapture(result.raw_path)).rejects.toThrow('Checksum mismatch');
    await expect(replayEvidence({ raw_path: result.raw_path })).rejects.toThrow('Checksum mismatch');
  });

  test('anchors the raw checksum inventory in SQLite against local rewrites', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-anchor-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-anchor-window',
      attempt_id: () => 'attempt_anchor',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    await writeFile(join(result.raw_path, 'probe-report.json'), '{}\n');
    await unlink(join(result.raw_path, 'checksums.json'));
    await writeChecksumInventory(result.raw_path);

    await expect(captureEvidence({
      adapter: { request: async () => { throw new Error('must remain offline'); } },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-anchor-window',
      attempt_id: () => 'not_used',
      now: () => new Date('2026-08-23T18:05:15.000Z'),
    })).rejects.toThrow('checksum inventory hash mismatch');
  });

  test('opens an accepted version-one capture without migrating its database', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-v1-reader-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-v1-reader-window',
      attempt_id: () => 'attempt_v1_reader',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    const databasePath = join(stateRoot, 'aan-tv.sqlite');
    const downgrade = new Database(databasePath);
    try {
      downgrade.transaction(() => {
        downgrade.exec([
          'drop table chain_events;',
          'drop table chain_extrinsics;',
          'drop table chain_blocks;',
          'drop table chain_capture_ranges;',
          'drop table chain_capture_runs;',
          'drop table chain_networks;',
          'drop table explorer_editions;',
          'drop table explorer_records;',
          'drop table explorer_current;',
          'drop table explorer_captures;',
          'drop table activity_withheld_records;',
          'drop table activity_events;',
          'drop table activity_programs;',
          'drop table activity_participants;',
          'drop table activity_runs;',
          'drop table disputes_public;',
          'drop table dispute_receipts;',
          'drop table corrections;',
          'drop table editions;',
          'drop table publication_artifacts;',
          'drop table publications;',
          'drop table explanation_values;',
          'drop table explanation_runs;',
          'drop table observation_values;',
          'drop table observation_runs;',
          'drop table context_clusters;',
          'drop table trace_edges;',
          'drop table trace_nodes;',
          'drop table traces;',
          'drop table trace_runs;',
          'drop table normalized_observations;',
        ].join(' '));
        downgrade.prepare('delete from schema_migrations where version in (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14)').run();
        downgrade.pragma('user_version = 1');
      })();
    } finally {
      downgrade.close();
    }

    await expect(openAcceptedCapture({
      database_path: databasePath,
      attempt_id: result.attempt.attempt_id,
    })).resolves.toMatchObject({
      attempt: { attempt_id: 'attempt_v1_reader', disposition: 'captured' },
      inventory_sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });

    const unchanged = new Database(databasePath, { readonly: true });
    try {
      expect(unchanged.pragma('user_version', { simple: true })).toBe(1);
      expect(unchanged.prepare('select version, name from schema_migrations').all()).toEqual([
        { version: 1, name: 'capture-foundation' },
      ]);
      expect(unchanged.prepare(
        "select name from sqlite_master where type = 'table' and name = 'trace_runs'",
      ).get()).toBeUndefined();
    } finally {
      unchanged.close();
    }
  });

  test('rejects a self-consistent replay manifest that escapes the response directory', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-path-'));
    temporaryRoots.push(stateRoot);
    const result = await captureEvidence({
      adapter: new SyntheticVaraAdapter(),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-path-window',
      attempt_id: () => 'attempt_path',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });
    const manifestPath = join(result.raw_path, 'requests.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      exchanges: Array<{ response_body_path: string }>;
    };
    const outsidePath = join(result.raw_path, '..', 'outside.body');
    await writeFile(outsidePath, 'not evidence');
    manifest.exchanges[0]!.response_body_path = '../outside.body';
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    await unlink(join(result.raw_path, 'checksums.json'));
    await writeChecksumInventory(result.raw_path);

    await expect(replayEvidence({ raw_path: result.raw_path }))
      .rejects.toThrow('escaped the response directory');
  });

  test('replays concurrent multi-page branches independently of response timing', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-capture-concurrent-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('registry:1', syntheticResponse('registry:1', {
      data: { allApplications: {
        totalCount: 3,
        nodes: [{ id: '0x01', handle: 'one', status: 'Submitted' }],
        pageInfo: { hasNextPage: true, endCursor: 'registry-1' },
      } },
    }));
    responses.set('registry:2', syntheticResponse('registry:2', {
      data: { allApplications: {
        totalCount: 3,
        nodes: [{ id: '0x02', handle: 'two', status: 'Live' }],
        pageInfo: { hasNextPage: true, endCursor: 'registry-2' },
      } },
    }));
    responses.set('registry:3', syntheticResponse('registry:3', {
      data: { allApplications: {
        totalCount: 3,
        nodes: [{ id: '0x03', handle: 'three', status: 'Building' }],
        pageInfo: { hasNextPage: false, endCursor: 'registry-3' },
      } },
    }));
    responses.set('interactions:current:1', syntheticResponse('interactions:current:1', {
      data: { allInteractions: {
        totalCount: 3,
        nodes: [{ id: 'interaction:1', substrateBlockNumber: 90 }],
        pageInfo: { hasNextPage: true, endCursor: 'current-1' },
      } },
    }));
    responses.set('interactions:current:2', syntheticResponse('interactions:current:2', {
      data: { allInteractions: {
        totalCount: 3,
        nodes: [{ id: 'interaction:2', substrateBlockNumber: 91 }],
        pageInfo: { hasNextPage: true, endCursor: 'current-2' },
      } },
    }));
    responses.set('interactions:current:3', syntheticResponse('interactions:current:3', {
      data: { allInteractions: {
        totalCount: 3,
        nodes: [{ id: 'interaction:3', substrateBlockNumber: 92 }],
        pageInfo: { hasNextPage: false, endCursor: 'current-3' },
      } },
    }));
    const delegate = new SyntheticVaraAdapter(responses);
    const result = await captureEvidence({
      adapter: {
        request: async (request) => {
          if (request.request_id === 'registry:2') {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
          return delegate.request(request);
        },
      },
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'fixture-concurrent-window',
      attempt_id: () => 'attempt_concurrent',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    await expect(replayEvidence({ raw_path: result.raw_path })).resolves.toMatchObject({
      report: {
        registry: { captured_count: 3, page_count: 3 },
        windows: { current: { captured_count: 3, page_count: 3 } },
      },
    });
  });
});
