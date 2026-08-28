/**
 * Runtime gate.
 *
 * The repository pins one supported Node line in `.tool-versions` and repeats
 * it in each package's `engines`. This check fails early and by name rather
 * than letting an unsupported runtime surface as an unrelated build error.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT, WEB_ROOT } from './lib/paths.ts';

type Manifest = {
  readonly engines?: { readonly node?: string };
  readonly packageManager?: string;
};

function parseRange(range: string): { readonly min: string; readonly maxMajor: number } {
  const min = /(?:>=)\s*(\d+\.\d+\.\d+)/.exec(range)?.[1];
  const maxMajor = /<\s*(\d+)/.exec(range)?.[1];
  if (min === undefined || maxMajor === undefined) {
    throw new Error('engines.node must be of the form ">=x.y.z <n": ' + range);
  }
  return { min, maxMajor: Number(maxMajor) };
}

function compareVersions(left: string, right: string): number {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);
  for (let index = 0; index < 3; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function main(): void {
  const problems: string[] = [];

  const manifest = JSON.parse(
    readFileSync(join(WEB_ROOT, 'package.json'), 'utf8'),
  ) as Manifest;

  const range = manifest.engines?.node;
  if (range === undefined) {
    problems.push('web/package.json declares no engines.node');
  } else {
    const { min, maxMajor } = parseRange(range);
    const running = process.versions.node;
    if (compareVersions(running, min) < 0 || Number(running.split('.')[0]) >= maxMajor) {
      problems.push('Node ' + running + ' is outside the supported range ' + range);
    }

    // `.tool-versions` is the repository-wide pin; the package range must admit it.
    const toolVersions = readFileSync(join(REPO_ROOT, '.tool-versions'), 'utf8');
    const pinnedNode = /^nodejs\s+(\S+)$/m.exec(toolVersions)?.[1];
    if (pinnedNode === undefined) {
      problems.push('.tool-versions pins no nodejs version');
    } else if (compareVersions(pinnedNode, min) < 0) {
      problems.push(
        '.tool-versions pins nodejs ' + pinnedNode + ', below the package minimum ' + min,
      );
    }

    const pinnedPnpm = /^pnpm\s+(\S+)$/m.exec(toolVersions)?.[1];
    if (pinnedPnpm !== undefined && manifest.packageManager !== 'pnpm@' + pinnedPnpm) {
      problems.push(
        'packageManager is ' + String(manifest.packageManager)
        + ' but .tool-versions pins pnpm ' + pinnedPnpm,
      );
    }
  }

  if (problems.length > 0) {
    process.stderr.write('Runtime gate failed:\n');
    for (const problem of problems) process.stderr.write('  ' + problem + '\n');
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Runtime gate passed on Node ' + process.versions.node + '.\n');
}

main();
