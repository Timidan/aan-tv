import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { WEB_ROOT } from '../../scripts/lib/paths.ts';

/**
 * The fixture boundary.
 *
 * Fixtures exist so shared states have a well-formed shape to render in tests.
 * A fixture reachable from a rendered surface would put an invented identifier,
 * digest, count or timestamp on a page that claims to show live evidence, so
 * the import is blocked by lint and asserted here as well.
 *
 * The same test covers the read boundary: a rendered surface reaches evidence
 * over the T09 HTTP interface, never through core internals or a database.
 */

const RENDERED_DIRECTORIES = ['app', 'components', 'lib'];

const FORBIDDEN_IMPORTS: readonly { pattern: RegExp; why: string }[] = [
  { pattern: /from\s+['"][^'"]*test\/fixtures/, why: 'imports a test fixture' },
  { pattern: /from\s+['"]better-sqlite3['"]/, why: 'opens SQLite directly' },
  { pattern: /from\s+['"]node:sqlite['"]/, why: 'opens SQLite directly' },
  { pattern: /from\s+['"][^'"]*core\/src\//, why: 'imports core internals' },
  { pattern: /from\s+['"]@aan-tv\/core/, why: 'imports the core package' },
  { pattern: /from\s+['"]node:fs['"]/, why: 'reads the filesystem for evidence' },
];

function walk(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'contracts') continue;
      found.push(...walk(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      found.push(full);
    }
  }
  return found;
}

const files = RENDERED_DIRECTORIES.flatMap((dir) => walk(join(WEB_ROOT, dir)));

describe('rendered surfaces', () => {
  it('finds source to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('never reaches a fixture, a database, core internals or the filesystem', () => {
    const violations: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const rule of FORBIDDEN_IMPORTS) {
        if (rule.pattern.test(text)) {
          violations.push(relative(WEB_ROOT, file) + ' ' + rule.why);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps the read layer server-only', () => {
    for (const name of ['lib/api/client.ts', 'lib/api/read.ts']) {
      const text = readFileSync(join(WEB_ROOT, name), 'utf8');
      expect(text).toContain("import 'server-only'");
    }
  });
});
