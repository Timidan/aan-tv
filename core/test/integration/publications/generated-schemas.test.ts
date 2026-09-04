import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import { renderPublicSchemas } from '../../../scripts/generate-schemas.js';

describe('generated publication schemas', () => {
  it('ships every publication-boundary schema as strict valid JSON Schema', async () => {
    const names = [
      'input-pack.schema.json',
      'manifest-core.schema.json',
      'publication-index.schema.json',
      'release.schema.json',
      'signature.schema.json',
      'activity-event.schema.json',
    ];
    const rendered = renderPublicSchemas();
    const schemaRoot = resolve(import.meta.dirname, '../../../schemas');
    for (const name of names) {
      const expected = rendered.get(name);
      expect(expected).toBeDefined();
      const actual = await readFile(join(schemaRoot, name), 'utf8');
      expect(actual).toBe(expected);
      expect(() => new Ajv({ strict: true }).compile(JSON.parse(actual) as object)).not.toThrow();
    }
  });
});
