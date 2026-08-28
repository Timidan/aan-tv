import { describe, expect, test } from 'vitest';

import { runCli } from '../../src/cli/run.js';
import { CaptureRejectedError } from '../../src/capture/index.js';

describe('AAN-TV backend CLI', () => {
  test('help exposes the backend canary workflow without performing work', async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = await runCli({
      args: ['--help'],
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    });

    expect(exitCode).toBe(0);
    expect(stdout.join('\n')).toContain('source probe');
    expect(stdout.join('\n')).toContain('source monitor');
    expect(stdout.join('\n')).toContain('source capture');
    expect(stdout.join('\n')).toContain('source replay');
    expect(stdout.join('\n')).toContain('source recover');
    expect(stdout.join('\n')).toContain('identity build');
    expect(stdout.join('\n')).toContain('trace build');
    expect(stdout.join('\n')).toContain('observe');
    expect(stdout.join('\n')).toContain('explain');
    expect(stdout.join('\n')).toContain('publish build');
    expect(stdout.join('\n')).toContain('publish verify');
    expect(stdout.join('\n')).toContain('recompute');
    expect(stderr).toEqual([]);
  });

  test('version comes from the backend package contract', async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = await runCli({
      args: ['--version'],
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    });

    expect(exitCode).toBe(0);
    expect(stdout).toEqual(['@aan-tv/core 0.1.0']);
    expect(stderr).toEqual([]);
  });

  test('source probe emits one machine-readable report', async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];

    const exitCode = await runCli({
      args: ['source', 'probe'],
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    }, {
      sourceProbe: async () => ({ source_health: 'healthy', activity_state: 'quiet' }),
    });

    expect(exitCode).toBe(0);
    expect(JSON.parse(stdout.join('\n'))).toEqual({
      source_health: 'healthy',
      activity_state: 'quiet',
    });
    expect(stderr).toEqual([]);
  });

  test('accepts pnpm argument separator before a command', async () => {
    const stdout: string[] = [];

    const exitCode = await runCli({
      args: ['--', 'source', 'probe'],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      sourceProbe: async () => ({ source_health: 'healthy' }),
    });

    expect(exitCode).toBe(0);
    expect(JSON.parse(stdout.join('\n'))).toEqual({ source_health: 'healthy' });
  });

  test('routes a health-only monitor refresh to an explicit state root', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const exitCode = await runCli({
      args: ['source', 'monitor', '--state-root', '/srv/aan'],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      sourceMonitor: async (input) => {
        calls.push(input);
        return { state: 'healthy' };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{ state_root: '/srv/aan' }]);
    expect(JSON.parse(stdout.join('\n'))).toEqual({ state: 'healthy' });
  });

  test('returns a nonzero health result after emitting degraded monitor state', async () => {
    const stdout: string[] = [];
    const exitCode = await runCli({
      args: ['source', 'monitor', '--state-root', '/srv/aan'],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      sourceMonitor: async () => ({ state: 'unavailable', reason_codes: ['source_unavailable'] }),
    });

    expect(exitCode).toBe(3);
    expect(JSON.parse(stdout.join('\n'))).toEqual({
      state: 'unavailable',
      reason_codes: ['source_unavailable'],
    });
  });

  test('routes capture paths and idempotency through the production command contract', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const exitCode = await runCli({
      args: [
        'source', 'capture',
        '--database', '/srv/aan/state.db',
        '--raw', '/srv/aan/raw',
        '--idempotency-key', 'window-01',
        '--attempt-id', 'attempt-01',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      sourceProbe: async () => ({}),
      sourceCapture: async (input) => {
        calls.push(input);
        return { disposition: 'captured' };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      state_root: '/srv/aan',
      database_path: '/srv/aan/state.db',
      raw_root: '/srv/aan/raw',
      idempotency_key: 'window-01',
      attempt_id: 'attempt-01',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toEqual({ disposition: 'captured' });
  });

  test('routes frozen replay and database migration without source access', async () => {
    const stdout: string[] = [];
    const calls: string[] = [];
    const dependencies = {
      sourceProbe: async () => ({}),
      sourceReplay: async (rawPath: string) => {
        calls.push('replay:' + rawPath);
        return { replay: 'exact' };
      },
      databaseMigrate: async (databasePath: string) => {
        calls.push('migrate:' + databasePath);
        return { schema_version: 1 };
      },
    };

    expect(await runCli({
      args: ['source', 'replay', '--raw', '/srv/aan/raw/attempt-01'],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: ['db', 'migrate', '--database', '/srv/aan/state.db'],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(calls).toEqual([
      'replay:/srv/aan/raw/attempt-01',
      'migrate:/srv/aan/state.db',
    ]);
  });

  test('routes recovery to the explicitly selected existing database', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];

    const exitCode = await runCli({
      args: [
        'source', 'recover',
        '--state-root', '/srv/aan',
        '--database', '/srv/aan/custom.db',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      sourceRecover: async (input) => {
        calls.push(input);
        return { recovered_attempt_ids: ['attempt-01'] };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      state_root: '/srv/aan',
      database_path: '/srv/aan/custom.db',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toEqual({
      recovered_attempt_ids: ['attempt-01'],
    });
  });

  test('routes identity construction through an accepted database attempt', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const exitCode = await runCli({
      args: [
        'identity', 'build',
        '--database', '/srv/aan/state.db',
        '--attempt', 'attempt-01',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      identityBuild: async (input) => {
        calls.push(input);
        return { declaration_count: 97 };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      database_path: '/srv/aan/state.db',
      attempt_id: 'attempt-01',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toEqual({ declaration_count: 97 });
  });

  test('routes trace construction and persistence through an accepted attempt', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const exitCode = await runCli({
      args: [
        'trace', 'build',
        '--database', '/srv/aan/state.db',
        '--attempt', 'attempt-01',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      traceBuild: async (input) => {
        calls.push(input);
        return { semantic_sha256: 'a'.repeat(64), reused: false };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      database_path: '/srv/aan/state.db',
      attempt_id: 'attempt-01',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toMatchObject({ reused: false });
  });

  test('routes a frozen observation cutoff through the accepted attempt', async () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const calls: unknown[] = [];
    const exitCode = await runCli({
      args: [
        'observe',
        '--database', '/srv/aan/state.db',
        '--attempt', 'attempt-01',
        '--at', '2026-08-23T18:05:14.000Z',
      ],
      stdout: (line) => stdout.push(line),
      stderr: (line) => stderr.push(line),
    }, {
      observationBuild: async (input) => {
        calls.push(input);
        return { semantic_sha256: 'a'.repeat(64), reused: false };
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      database_path: '/srv/aan/state.db',
      attempt_id: 'attempt-01',
      cutoff_at: '2026-08-23T18:05:14.000Z',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toMatchObject({ reused: false });
    expect(stderr).toEqual([]);
  });

  test('requires an explicit observation cutoff instead of silently re-windowing', async () => {
    const stderr: string[] = [];
    const exitCode = await runCli({
      args: ['observe', '--database', '/srv/aan/state.db', '--attempt', 'attempt-01'],
      stdout: () => undefined,
      stderr: (line) => stderr.push(line),
    });

    expect(exitCode).toBe(2);
    expect(stderr).toEqual(['Missing required option: --at']);
  });

  test('selects one exact trace or network-window explanation from the persisted artifact', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const explanation = {
      explanation_id: 'explanation_' + '1'.repeat(64),
      subject: {
        kind: 'network_window',
        window_id: 'window_' + '2'.repeat(64),
        window_kind: 'current',
        start: '2026-08-09T18:05:14.000Z',
        end: '2026-08-23T18:05:14.000Z',
      },
    };
    const exitCode = await runCli({
      args: [
        'explain',
        '--database', '/srv/aan/state.db',
        '--attempt', 'attempt-01',
        '--window', 'current',
        '--format', 'json',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, {
      explanationBuild: async (input) => {
        calls.push(input);
        return {
          artifact: {
            schema_version: 1,
            explanation_method_version: 'explanation-v1',
            method_config_sha256: '3'.repeat(64),
            attempt_id: 'attempt-01',
            normalization_input_sha256: '4'.repeat(64),
            trace_semantic_sha256: '5'.repeat(64),
            observation_semantic_sha256: '6'.repeat(64),
            capability_contract_sha256: '7'.repeat(64),
            coverage_contract_sha256: '8'.repeat(64),
            explanation_input_sha256: '9'.repeat(64),
            semantic_sha256: 'a'.repeat(64),
            explanations: [explanation],
          },
          persistence: { reused: false },
        } as never;
      },
    });

    expect(exitCode).toBe(0);
    expect(calls).toEqual([{
      database_path: '/srv/aan/state.db',
      attempt_id: 'attempt-01',
    }]);
    expect(JSON.parse(stdout.join('\n'))).toMatchObject({
      attempt_id: 'attempt-01',
      explanation,
      persistence: { reused: false },
    });
  });

  test('requires exactly one explanation subject selector and JSON format', async () => {
    const stderr: string[] = [];
    const exitCode = await runCli({
      args: [
        'explain', '--database', '/srv/aan/state.db', '--attempt', 'attempt-01',
        '--trace', 'trace_' + '1'.repeat(64), '--window', 'current', '--format', 'json',
      ],
      stdout: () => undefined,
      stderr: (line) => stderr.push(line),
    });

    expect(exitCode).toBe(2);
    expect(stderr).toEqual(['Provide exactly one of --trace or --window']);
  });

  test('does not treat a flag value that resembles help as global help', async () => {
    const stderr: string[] = [];
    const exitCode = await runCli({
      args: ['source', 'capture', '--attempt-id', '--help'],
      stdout: () => undefined,
      stderr: (line) => stderr.push(line),
    });

    expect(exitCode).toBe(2);
    expect(stderr).toEqual(['Missing value for --attempt-id']);
  });

  test('routes publication build, verification, and recompute through explicit paths', async () => {
    const stdout: string[] = [];
    const calls: unknown[] = [];
    const dependencies = {
      publicationBuild: async (input: unknown) => {
        calls.push({ build: input });
        return { publication_id: 'pub_' + '1'.repeat(64) };
      },
      publicationVerify: async (input: unknown) => {
        calls.push({ verify: input });
        return { valid: true };
      },
      publicationRecompute: async (input: unknown) => {
        calls.push({ recompute: input });
        return { offline: true };
      },
    };
    expect(await runCli({
      args: [
        'publish', 'build', '--database', '/srv/aan/state.db', '--attempt', 'attempt-01',
        '--status', '/srv/aan/operations/status.json',
        '--out', '/srv/aan/publications', '--key', '/run/keys/publication.pem',
        '--key-id', 'key-01', '--publisher', 'aan-tv',
        '--promotion', 'candidate',
        '--trusted-public-keys', '/etc/aan/signing/trusted',
        '--editorial-root', '/srv/aan/editorial',
        '--predecessor', 'pub_' + 'a'.repeat(64),
        '--correction-of', 'pub_' + 'a'.repeat(64),
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'publish', 'verify', '--publication', '/srv/aan/publications/pub_01',
        '--public-key', '/etc/aan/publication.pub',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'recompute', '--bundle', '/srv/aan/publications/pub_01',
        '--clean', '/srv/aan/recompute', '--public-key', '/etc/aan/publication.pub',
      ],
      stdout: (line) => stdout.push(line),
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(calls).toEqual([
      { build: {
        database_path: '/srv/aan/state.db',
        operational_status_path: '/srv/aan/operations/status.json',
        attempt_id: 'attempt-01',
        publication_root: '/srv/aan/publications',
        private_key_path: '/run/keys/publication.pem',
        key_id: 'key-01',
        publisher_id: 'aan-tv',
        editorial_root: '/srv/aan/editorial',
        predecessor_publication_id: 'pub_' + 'a'.repeat(64),
        correction_of_publication_id: 'pub_' + 'a'.repeat(64),
        promote: false,
        trusted_public_keys_path: '/etc/aan/signing/trusted',
      } },
      { verify: {
        publication_path: '/srv/aan/publications/pub_01',
        public_key_path: '/etc/aan/publication.pub',
      } },
      { recompute: {
        publication_path: '/srv/aan/publications/pub_01',
        clean_root: '/srv/aan/recompute',
        public_key_path: '/etc/aan/publication.pub',
      } },
    ]);
  });

  test('routes the read server through explicit publication, status, key, and network options', async () => {
    const calls: unknown[] = [];
    const output: string[] = [];
    const code = await runCli({
      args: [
        'serve',
        '--publication-root', '/tmp/aan-publications',
        '--status', '/tmp/aan-status.json',
        '--public-key', '/tmp/aan-public.pem',
        '--host', '127.0.0.1',
        '--port', '4317',
        '--cors-origin', 'https://aan.tv',
        '--public-base-url', 'https://aan.tv',
      ],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, {
      readServerServe: async (input) => {
        calls.push(input);
        return { listening: true, origin: 'http://127.0.0.1:4317' };
      },
    });
    expect(code).toBe(0);
    expect(calls).toEqual([{
      publication_root: '/tmp/aan-publications',
      operational_status_path: '/tmp/aan-status.json',
      public_key_path: '/tmp/aan-public.pem',
      host: '127.0.0.1',
      port: 4317,
      cors_origin: 'https://aan.tv',
      public_base_url: 'https://aan.tv',
    }]);
    expect(JSON.parse(output[0]!)).toMatchObject({ listening: true });
  });

  test('routes the isolated intake server and dispute lifecycle through explicit spool paths', async () => {
    const calls: unknown[] = [];
    const output: string[] = [];
    const dependencies = {
      intakeServerServe: async (input: unknown) => {
        calls.push({ serve: input });
        return { listening: true, origin: 'http://127.0.0.1:4318' };
      },
      disputeTriage: async (input: unknown) => {
        calls.push({ triage: input });
        return { state: 'triaged' };
      },
      disputeClose: async (input: unknown) => {
        calls.push({ close: input });
        return { state: 'closed' };
      },
      disputeRetain: async (input: unknown) => {
        calls.push({ retain: input });
        return { rejected_private_deleted: 0, closed_contacts_deleted: 0 };
      },
      disputeIngest: async (input: unknown) => {
        calls.push({ ingest: input });
        return { receipt_count: 0, public_case_count: 0 };
      },
    };
    expect(await runCli({
      args: [
        'intake', 'serve', '--spool', '/srv/aan/intake',
        '--rate-limit-secret-file', '/run/keys/intake-rate-limit',
        '--host', '127.0.0.1', '--port', '4318', '--cors-origin', 'https://aan.tv',
      ],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'dispute', 'triage', 'receipt_' + 'A'.repeat(43),
        '--spool', '/srv/aan/intake', '--decision', 'open', '--operator', 'editor-01',
      ],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'dispute', 'close', 'case_' + 'b'.repeat(32),
        '--spool', '/srv/aan/intake', '--operator', 'editor-02',
        '--correction-publication', 'pub_' + 'c'.repeat(64),
      ],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: ['dispute', 'retain', '--spool', '/srv/aan/intake'],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'dispute', 'ingest', '--spool', '/srv/aan/intake',
        '--database', '/srv/aan/state.sqlite',
      ],
      stdout: (line) => output.push(line),
      stderr: (line) => output.push(line),
    }, dependencies)).toBe(0);
    expect(calls).toEqual([
      { serve: {
        spool_root: '/srv/aan/intake',
        rate_limit_secret_path: '/run/keys/intake-rate-limit',
        host: '127.0.0.1',
        port: 4318,
        cors_origin: 'https://aan.tv',
      } },
      { triage: {
        spool_root: '/srv/aan/intake',
        receipt_token: 'receipt_' + 'A'.repeat(43),
        decision: 'open',
        operator_id: 'editor-01',
      } },
      { close: {
        spool_root: '/srv/aan/intake',
        public_case_id: 'case_' + 'b'.repeat(32),
        operator_id: 'editor-02',
        correction_publication_id: 'pub_' + 'c'.repeat(64),
      } },
      { retain: { spool_root: '/srv/aan/intake' } },
      { ingest: {
        spool_root: '/srv/aan/intake',
        database_path: '/srv/aan/state.sqlite',
      } },
    ]);
  });

  test('routes Edition and correction validation through explicit trust anchors', async () => {
    const calls: unknown[] = [];
    const dependencies = {
      editionValidate: async (input: unknown) => {
        calls.push({ edition: input });
        return { valid: true };
      },
      correctionValidate: async (input: unknown) => {
        calls.push({ correction: input });
        return { valid: true };
      },
    };
    expect(await runCli({
      args: [
        'edition', 'validate', 'editorial/editions/edition-0.md',
        '--publication-root', '/srv/aan/publications',
        '--public-key', '/etc/aan/publication.pub',
      ],
      stdout: () => undefined,
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(await runCli({
      args: [
        'correction', 'validate', 'editorial/corrections/fix-001.json',
        '--publication-root', '/srv/aan/publications',
        '--public-key', '/etc/aan/publication.pub',
      ],
      stdout: () => undefined,
      stderr: () => undefined,
    }, dependencies)).toBe(0);
    expect(calls).toEqual([
      { edition: {
        edition_path: process.cwd().replace(/\/core$/, '') + '/editorial/editions/edition-0.md',
        publication_root: '/srv/aan/publications',
        public_key_path: '/etc/aan/publication.pub',
      } },
      { correction: {
        correction_path: process.cwd().replace(/\/core$/, '') + '/editorial/corrections/fix-001.json',
        publication_root: '/srv/aan/publications',
        public_key_path: '/etc/aan/publication.pub',
      } },
    ]);
  });

  test('uses a distinct exit code for an expected withheld capture', async () => {
    const stderr: string[] = [];
    const rejected = {
      reused: false,
      attempt: {
        schema_version: 1 as const,
        attempt_id: 'attempt-withheld',
        source_id: 'vara-agent-network',
        started_at: '2026-08-23T18:05:14.000Z',
        completed_at: '2026-08-23T18:05:15.000Z',
        disposition: 'withheld' as const,
        evidence_cutoff_block: null,
        capability_contract_sha256: null,
        raw_root: '/srv/aan/raw/attempt-withheld',
        reason_codes: ['schema_incompatible'],
      },
      report: null,
      health_after: null,
      status: {
        schema_version: 1 as const,
        observed_at: '2026-08-23T18:05:15.000Z',
        attempt_id: 'attempt-withheld',
        state: 'degraded' as const,
        reason_codes: ['schema_incompatible'],
        indexer_head: null,
        finalized_head: null,
        current_publication_id: null,
        publication_evidence_cutoff_block: null,
      },
      raw_path: '/srv/aan/raw/attempt-withheld',
    };

    const exitCode = await runCli({
      args: ['source', 'capture', '--state-root', '/srv/aan'],
      stdout: () => undefined,
      stderr: (line) => stderr.push(line),
    }, {
      sourceCapture: async () => { throw new CaptureRejectedError(rejected); },
    });

    expect(exitCode).toBe(3);
    expect(JSON.parse(stderr.join('\n'))).toMatchObject({
      attempt: { disposition: 'withheld' },
    });
  });
});
