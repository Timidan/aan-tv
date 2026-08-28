import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import {
  refreshOperationalStatus,
  SourceTransportError,
  type SourceAdapter,
  type SourceRequest,
  type SourceResponse,
} from '../../src/capture/index.js';
import { atomicWriteJson } from '../../src/capture/files.js';

const encoder = new TextEncoder();
const roots: string[] = [];

function jsonResponse(requestId: string, value: unknown): SourceResponse {
  return {
    request_id: requestId,
    url: 'https://fixture.invalid/' + requestId,
    status: 200,
    captured_at: '2026-08-28T04:30:00.000Z',
    headers: { 'content-type': 'application/json' },
    body: encoder.encode(JSON.stringify(value)),
  };
}

class HealthAdapter implements SourceAdapter {
  readonly calls: SourceRequest[] = [];

  constructor(
    private readonly health: Record<string, unknown>,
    private readonly transportError = false,
  ) {}

  async request(request: SourceRequest): Promise<SourceResponse> {
    this.calls.push(request);
    if (this.transportError) {
      throw new SourceTransportError(request.request_id, 'fixture unavailable');
    }
    if (request.request_id === 'health') return jsonResponse('health', this.health);
    if (request.request_id === 'rpc:finalized-head') {
      return jsonResponse(request.request_id, {
        jsonrpc: '2.0',
        id: 1,
        result: '0xfinalized',
      });
    }
    if (request.request_id === 'rpc:finalized-header') {
      return jsonResponse(request.request_id, {
        jsonrpc: '2.0',
        id: 2,
        result: { number: '0x64' },
      });
    }
    throw new Error('Monitor made an evidence request: ' + request.request_id);
  }
}

const config = {
  graphql_url: 'https://graphql.fixture.invalid',
  health_url: 'https://health.fixture.invalid',
  rpc_url: 'https://rpc.fixture.invalid',
  network_program_id: '0x' + 'a'.repeat(64),
  season_id: 1,
  timeout_ms: 1_000,
  max_response_bytes: 1_000_000,
  max_cursor_age_ms: 900_000,
};

function healthyResponse(): Record<string, unknown> {
  return {
    ok: true,
    chainHead: 110,
    lastProcessedBlock: 105,
    lag: 5,
    maxLag: 100,
    cursorUpdatedAt: String(Date.parse('2026-08-28T04:29:00.000Z')),
  };
}

async function stateRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'aan-monitor-'));
  roots.push(root);
  return root;
}

async function seedStatus(root: string, observedAt = '2026-08-28T04:00:00.000Z'): Promise<void> {
  await atomicWriteJson(join(root, 'operations', 'status.json'), {
    schema_version: 1,
    observed_at: observedAt,
    attempt_id: 'capture-before-monitor',
    state: 'quiet',
    reason_codes: ['complete_window_no_activity'],
    indexer_head: 90,
    finalized_head: 90,
    current_publication_id: 'pub_' + 'b'.repeat(64),
    publication_evidence_cutoff_block: 90,
  });
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('source-health operational monitor', () => {
  test('advances only the live clock and preserves the Publication clock', async () => {
    const root = await stateRoot();
    await seedStatus(root);
    const adapter = new HealthAdapter(healthyResponse());

    const status = await refreshOperationalStatus({
      adapter,
      config,
      state_root: root,
      now: () => new Date('2026-08-28T04:30:00.000Z'),
    });

    expect(adapter.calls.map((call) => call.request_id).sort()).toEqual([
      'health',
      'rpc:finalized-head',
      'rpc:finalized-header',
    ]);
    expect(status).toMatchObject({
      observed_at: '2026-08-28T04:30:00.000Z',
      state: 'healthy',
      reason_codes: ['source_health_complete'],
      indexer_head: 105,
      finalized_head: 100,
      current_publication_id: 'pub_' + 'b'.repeat(64),
      publication_evidence_cutoff_block: 90,
    });
  });

  test('publishes transport unavailability without converting it to quiet', async () => {
    const root = await stateRoot();
    await seedStatus(root);
    const adapter = new HealthAdapter(healthyResponse(), true);

    const status = await refreshOperationalStatus({
      adapter,
      config,
      state_root: root,
      now: () => new Date('2026-08-28T04:35:00.000Z'),
    });

    expect(status).toMatchObject({
      state: 'unavailable',
      reason_codes: ['source_transport_error'],
      indexer_head: null,
      finalized_head: null,
      current_publication_id: 'pub_' + 'b'.repeat(64),
    });
  });

  test('reports a reachable but lagging source as degraded', async () => {
    const root = await stateRoot();
    const response = healthyResponse();
    response.lag = 101;
    const status = await refreshOperationalStatus({
      adapter: new HealthAdapter(response),
      config,
      state_root: root,
      now: () => new Date('2026-08-28T04:30:00.000Z'),
    });

    expect(status).toMatchObject({
      state: 'degraded',
      reason_codes: ['source_health_degraded'],
      current_publication_id: null,
      publication_evidence_cutoff_block: null,
    });
  });

  test('cannot replace a newer operational clock', async () => {
    const root = await stateRoot();
    await seedStatus(root, '2026-08-28T04:40:00.000Z');

    const status = await refreshOperationalStatus({
      adapter: new HealthAdapter(healthyResponse()),
      config,
      state_root: root,
      now: () => new Date('2026-08-28T04:30:00.000Z'),
    });

    expect(status).toMatchObject({
      observed_at: '2026-08-28T04:40:00.000Z',
      attempt_id: 'capture-before-monitor',
      current_publication_id: 'pub_' + 'b'.repeat(64),
    });
  });

  test('rejects malformed prior status before making a source request', async () => {
    const root = await stateRoot();
    await mkdir(join(root, 'operations'), { recursive: true });
    await writeFile(join(root, 'operations', 'status.json'), '{}\n');
    const adapter = new HealthAdapter(healthyResponse());

    await expect(refreshOperationalStatus({
      adapter,
      config,
      state_root: root,
      now: () => new Date('2026-08-28T04:30:00.000Z'),
    })).rejects.toThrow('Operational status failed its public contract');
    expect(adapter.calls).toEqual([]);
  });
});
