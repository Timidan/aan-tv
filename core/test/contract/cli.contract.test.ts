import { describe, expect, test } from 'vitest';

import { runCli } from '../../src/cli/run.js';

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
    expect(stdout.join('\n')).toContain('source capture');
    expect(stdout.join('\n')).toContain('source replay');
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
});
