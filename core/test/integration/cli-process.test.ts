import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';

import { beforeAll, describe, expect, test } from 'vitest';

const execFileAsync = promisify(execFile);
const projectRoot = resolve(import.meta.dirname, '../..');

describe('AAN-TV CLI process', () => {
  beforeAll(async () => {
    await execFileAsync(
      resolve(projectRoot, 'node_modules/.bin/tsc'),
      ['-p', resolve(projectRoot, 'tsconfig.build.json')],
      { cwd: projectRoot },
    );
  });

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
  });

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
  });
});
