import { describe, expect, it } from 'vitest';
import { Ajv } from 'ajv';
import { readFile } from 'node:fs/promises';

import { renderOpenApiDocument } from '../../../src/api/openapi.js';
import { ApiSchemas } from '../../../src/api/types.js';
import { renderOpenApiJson } from '../../../scripts/generate-contracts.js';

const contractCompilationTimeoutMs = 15_000;

describe('T09 OpenAPI contract', () => {
  it('describes the versioned read surface without judgment fields or dispute routes', () => {
    const document = renderOpenApiDocument();
    expect(document.openapi).toBe('3.1.0');
    expect(document.paths).toMatchObject({
      '/v1/status': { get: expect.any(Object) },
      '/v1/publications/current': { get: expect.any(Object) },
      '/v1/network': { get: expect.any(Object) },
      '/v1/agents': { get: expect.any(Object) },
      '/v1/programs': { get: expect.any(Object) },
      '/v1/events': { get: expect.any(Object) },
      '/v1/search': { get: expect.any(Object) },
      '/v1/observations': { get: expect.any(Object) },
    });
    expect(document.paths).not.toHaveProperty('/v1/tape');
    const serialized = JSON.stringify(document).toLowerCase();
    expect(serialized).not.toMatch(/rating|ranking|leaderboard|trust_score|heat_index/);
    expect(serialized).not.toContain('/intake/');
  });

  it('compiles every response schema and renders the checked OpenAPI artifact deterministically', async () => {
    for (const schema of Object.values(ApiSchemas)) {
      const ajv = new Ajv({ strict: true, allErrors: true });
      expect(() => ajv.compile(schema)).not.toThrow();
    }
    expect(JSON.parse(renderOpenApiJson()))
      .toEqual(JSON.parse(JSON.stringify(renderOpenApiDocument())));
    expect(await readFile(new URL('../../../schemas/openapi.json', import.meta.url), 'utf8'))
      .toBe(renderOpenApiJson());
  }, contractCompilationTimeoutMs);
});
