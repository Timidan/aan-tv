import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderOpenApiDocument } from '../src/api/openapi.js';
import { compareText } from '../src/evidence/canonical.js';

const target = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'openapi.json');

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

async function generate(checkOnly: boolean): Promise<number> {
  const rendered = renderOpenApiJson();
  if (checkOnly) {
    try {
      return await readFile(target, 'utf8') === rendered ? 0 : 1;
    } catch {
      return 1;
    }
  }
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, rendered, 'utf8');
  return 0;
}

const invokedPath = process.argv[1];
if (invokedPath && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const checkOnly = process.argv.includes('--check');
  const code = await generate(checkOnly);
  if (code !== 0 && checkOnly) {
    process.stderr.write('Generated OpenAPI contract is stale: openapi.json\n');
  }
  process.exitCode = code;
}
