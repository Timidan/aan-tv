import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderOpenApiDocument } from '../src/api/openapi.js';
import { renderIntakeOpenApiDocument } from '../src/disputes/openapi.js';
import { compareText } from '../src/evidence/canonical.js';

const schemaDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'schemas');

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => compareText(left, right))
        .map(([key, entry]) => [key, sortJson(entry)]),
    );
  }
  return value;
}

export function renderOpenApiJson(): string {
  return JSON.stringify(sortJson(renderOpenApiDocument()), null, 2) + '\n';
}

export function renderIntakeOpenApiJson(): string {
  return JSON.stringify(sortJson(renderIntakeOpenApiDocument()), null, 2) + '\n';
}

async function generate(checkOnly: boolean): Promise<number> {
  const rendered = new Map([
    ['openapi.json', renderOpenApiJson()],
    ['intake-openapi.json', renderIntakeOpenApiJson()],
  ]);
  let result = 0;
  for (const [name, contents] of rendered) {
    const target = resolve(schemaDirectory, name);
    if (checkOnly) {
      try {
        if (await readFile(target, 'utf8') !== contents) result = 1;
      } catch {
        result = 1;
      }
    } else {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, contents, 'utf8');
    }
  }
  return result;
}

const invokedPath = process.argv[1];
if (invokedPath && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const checkOnly = process.argv.includes('--check');
  const code = await generate(checkOnly);
  if (code !== 0 && checkOnly) {
    process.stderr.write('Generated OpenAPI contracts are stale\n');
  }
  process.exitCode = code;
}
