import { describe, expect, test } from 'vitest';

import { renderPublicSchemas } from '../../scripts/generate-schemas.js';

describe('JSON Schema generation', () => {
  test('renders a deterministic file set from the TypeBox authority', () => {
    const first = renderPublicSchemas();
    const second = renderPublicSchemas();

    expect([...first.keys()]).toEqual([
      'capture-attempt.schema.json',
      'operational-status.schema.json',
      'source-capabilities.schema.json',
      'identity.schema.json',
      'observation.schema.json',
      'trace.schema.json',
      'trace-artifact.schema.json',
      'context-cluster.schema.json',
    ]);
    expect(first).toEqual(second);
    expect(first.get('operational-status.schema.json')).toContain('"additionalProperties": false');
  });
});
