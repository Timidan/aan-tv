import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterEach, describe, expect, it } from 'vitest';

import { methodReleaseFromLocalCheckout } from '../../../src/cli/commands/publish.js';

const execFileAsync = promisify(execFile);
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('Method source release checkout boundary', () => {
  it('selects repository-root Method paths when invoked from either root or core', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-method-checkout-'));
    directories.push(root);
    const core = join(root, 'core');
    await mkdir(join(core, 'src'), { recursive: true });
    await mkdir(join(core, 'migrations'), { recursive: true });
    await mkdir(join(core, 'schemas'), { recursive: true });
    await writeFile(join(core, 'src', 'method.ts'), 'export const method = 1;\n');
    await writeFile(join(core, 'migrations', '0001.sql'), 'select 1;\n');
    await writeFile(join(core, 'schemas', 'method.json'), '{}\n');
    await writeFile(join(core, 'package.json'), '{"name":"fixture"}\n');
    await writeFile(join(core, 'pnpm-lock.yaml'), 'lockfileVersion: "9.0"\n');
    await execFileAsync('git', ['init', '--quiet'], { cwd: root });
    await execFileAsync('git', ['config', 'user.name', 'Fixture'], { cwd: root });
    await execFileAsync('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd: root });
    await execFileAsync('git', ['add', 'core'], { cwd: root });
    await execFileAsync('git', ['commit', '--quiet', '-m', 'fixture'], { cwd: root });

    const fromRoot = await methodReleaseFromLocalCheckout(root);
    const fromCore = await methodReleaseFromLocalCheckout(core);

    expect(fromCore.release).toEqual(fromRoot.release);
    expect(fromCore.source).toEqual(fromRoot.source);
    const source = JSON.parse(Buffer.from(fromCore.source).toString('utf8')) as {
      files: Array<{ path: string }>;
    };
    expect(source.files.map((file) => file.path)).toEqual([
      'core/migrations/0001.sql',
      'core/package.json',
      'core/pnpm-lock.yaml',
      'core/schemas/method.json',
      'core/src/method.ts',
    ]);
  });
});
