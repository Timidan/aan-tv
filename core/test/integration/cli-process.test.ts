import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { join, resolve } from 'node:path';

import { afterEach, beforeAll, describe, expect, test } from 'vitest';

import { deriveAndPersistExplanations } from '../../src/explanations/persist.js';
import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import { createDerivationCapture } from '../helpers/derivation-fixture.js';

const execFileAsync = promisify(execFile);
const projectRoot = resolve(import.meta.dirname, '../..');
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('AAN-TV CLI process', () => {
  beforeAll(async () => {
    await execFileAsync(
      resolve(projectRoot, 'node_modules/.bin/tsc'),
      ['-p', resolve(projectRoot, 'tsconfig.build.json')],
      { cwd: projectRoot },
    );
  }, 30_000);

  test('development and built entry points expose the same contract', async () => {
    const development = await execFileAsync(
      resolve(projectRoot, 'node_modules/.bin/tsx'),
      [resolve(projectRoot, 'src/cli/main.ts'), '--help'],
      { cwd: projectRoot },
    );
    const built = await execFileAsync(
      process.execPath,
      [resolve(projectRoot, 'dist/cli/main.js'), '--help'],
      { cwd: projectRoot },
    );

    expect(development.stdout).toContain('source probe');
    expect(development.stderr).toBe('');
    expect(built).toEqual(development);
  }, 30_000);

  test('development and built entry points expose the same version', async () => {
    const development = await execFileAsync(
      resolve(projectRoot, 'node_modules/.bin/tsx'),
      [resolve(projectRoot, 'src/cli/main.ts'), '--version'],
      { cwd: projectRoot },
    );
    const built = await execFileAsync(
      process.execPath,
      [resolve(projectRoot, 'dist/cli/main.js'), '--version'],
      { cwd: projectRoot },
    );

    expect(development.stdout).toBe('@aan-tv/core 0.1.0\n');
    expect(built).toEqual(development);
  }, 30_000);

  test('development and built explain commands need no network or model credentials', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-cli-explain-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: '2026-08-23T18:05:14.000Z',
    });
    await deriveAndPersistExplanations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });
    const args = [
      'explain',
      '--database', fixture.database_path,
      '--attempt', fixture.attempt_id,
      '--window', 'current',
      '--format', 'json',
    ];
    const env = {
      ...process.env,
      AAN_SOURCE_ENDPOINT: '',
      ANTHROPIC_API_KEY: '',
      OPENAI_API_KEY: '',
    };
    const development = await execFileAsync(
      resolve(projectRoot, 'node_modules/.bin/tsx'),
      [resolve(projectRoot, 'src/cli/main.ts'), ...args],
      { cwd: projectRoot, env },
    );
    const built = await execFileAsync(
      process.execPath,
      [resolve(projectRoot, 'dist/cli/main.js'), ...args],
      { cwd: projectRoot, env },
    );

    expect(development.stderr).toBe('');
    expect(built.stderr).toBe('');
    expect(JSON.parse(development.stdout)).toMatchObject({
      attempt_id: fixture.attempt_id,
      explanation: {
        subject: { kind: 'network_window', window_kind: 'current' },
      },
      persistence: { reused: true },
    });
    expect(JSON.parse(built.stdout)).toEqual(JSON.parse(development.stdout));
  }, 15_000);
});
