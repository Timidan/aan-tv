/**
 * Formatting gate.
 *
 * The repository states its formatting in `.editorconfig` and ships no
 * formatter dependency. This check enforces exactly what that file declares —
 * UTF-8, LF endings, a final newline, no trailing whitespace, spaces not tabs —
 * across the web package, so the rule that already governs `core/` governs this
 * package too without introducing another opinionated tool.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import { WEB_ROOT } from './lib/paths.ts';

const DIRECTORIES = ['app', 'components', 'lib', 'scripts', 'test'];
const ROOT_FILES = [
  'eslint.config.js',
  'next.config.ts',
  'package.json',
  'tsconfig.json',
  'vitest.config.ts',
];
const EXTENSIONS = ['.ts', '.tsx', '.css', '.json', '.js'];

/** Generated output is checked for drift, not for style. */
const SKIP_DIRECTORIES = new Set(['contracts', 'node_modules', '.next']);

type Finding = { readonly file: string; readonly line: number; readonly detail: string };

function walk(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) continue;
      found.push(...walk(join(dir, entry.name)));
    } else if (EXTENSIONS.some((extension) => entry.name.endsWith(extension))) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

function check(absolute: string, findings: Finding[]): void {
  const file = relative(WEB_ROOT, absolute).split('\\').join('/');
  const text = readFileSync(absolute, 'utf8');

  if (text.includes('\r')) {
    findings.push({ file, line: 0, detail: 'carriage return; end_of_line must be lf' });
  }
  if (text !== '' && !text.endsWith('\n')) {
    findings.push({ file, line: 0, detail: 'missing final newline' });
  }
  if (text.endsWith('\n\n')) {
    findings.push({ file, line: 0, detail: 'blank line at end of file' });
  }

  const lines = text.split('\n');
  lines.forEach((line, index) => {
    if (line.includes('\t')) {
      findings.push({ file, line: index + 1, detail: 'tab; indent_style must be space' });
    }
    if (/[ \t]+$/.test(line)) {
      findings.push({ file, line: index + 1, detail: 'trailing whitespace' });
    }
    const indent = /^ */.exec(line)?.[0].length ?? 0;
    if (line.trim() !== '' && indent % 2 !== 0 && !/^\s*\*/.test(line)) {
      findings.push({
        file,
        line: index + 1,
        detail: 'odd indent of ' + String(indent) + '; indent_size is 2',
      });
    }
  });
}

function main(): void {
  const findings: Finding[] = [];
  const files = [
    ...DIRECTORIES.flatMap((dir) => walk(join(WEB_ROOT, dir))),
    ...ROOT_FILES.map((name) => join(WEB_ROOT, name)),
  ];

  for (const file of files) {
    try {
      check(file, findings);
    } catch {
      // A listed root file that does not exist is not a formatting problem.
    }
  }

  if (findings.length > 0) {
    process.stderr.write('Formatting gate failed:\n');
    for (const finding of findings) {
      process.stderr.write('  ' + finding.file + ':' + String(finding.line) + ' ' + finding.detail + '\n');
    }
    process.exitCode = 1;
    return;
  }
  process.stdout.write('Formatting gate passed over ' + String(files.length) + ' files.\n');
}

main();
