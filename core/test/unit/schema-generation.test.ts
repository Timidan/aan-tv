import { describe, expect, test } from 'vitest';

import { renderPublicSchemas } from '../../scripts/generate-schemas.js';
import { assertNeutralObservationVocabulary } from '../../src/observations/types.js';

describe('JSON Schema generation', () => {
  test('renders a deterministic file set from the TypeBox authority', () => {
    const first = renderPublicSchemas();
    const second = renderPublicSchemas();

    expect([...first.keys()]).toEqual([
      'capture-attempt.schema.json',
      'operational-status.schema.json',
      'source-capabilities.schema.json',
      'identity.schema.json',
      'activity-event.schema.json',
      'observation.schema.json',
      'trace.schema.json',
      'trace-artifact.schema.json',
      'context-cluster.schema.json',
      'signals.schema.json',
      'network-snapshot.schema.json',
      'explanation.schema.json',
      'input-pack.schema.json',
      'manifest-core.schema.json',
      'publication-index.schema.json',
      'release.schema.json',
      'signature.schema.json',
      'dispute-intake.schema.json',
      'dispute-receipt.schema.json',
      'dispute-public.schema.json',
      'edition.schema.json',
      'correction.schema.json',
      'api-problem.schema.json',
      'api-status-response.schema.json',
      'api-current-publication-response.schema.json',
      'api-well-known-response.schema.json',
      'api-network-response.schema.json',
      'api-agents-response.schema.json',
      'api-agent-response.schema.json',
      'api-programs-response.schema.json',
      'api-program-response.schema.json',
      'api-events-response.schema.json',
      'api-event-response.schema.json',
      'api-search-response.schema.json',
      'api-observations-response.schema.json',
      'api-trace-response.schema.json',
      'api-coverage-response.schema.json',
      'api-method-response.schema.json',
      'api-editions-response.schema.json',
      'api-edition-response.schema.json',
      'api-corrections-response.schema.json',
      'api-publication-response.schema.json',
      'api-input-pack-response.schema.json',
      'api-schema-inventory-response.schema.json',
      'api-tape-feed-response.schema.json',
      'api-edition-feed-response.schema.json',
    ]);
    expect(first).toEqual(second);
    expect(first.get('operational-status.schema.json')).toContain('"additionalProperties": false');
    for (const [filename, rendered] of first) {
      if (!filename.startsWith('api-')) continue;
      expect(JSON.parse(rendered)).toMatchObject({
        $id: 'https://aan.tv/schemas/' + filename,
      });
    }
  });

  test('keeps generated observation schema property names judgment-free', () => {
    const schemas = renderPublicSchemas();

    for (const filename of ['signals.schema.json', 'network-snapshot.schema.json']) {
      const rendered = schemas.get(filename);
      if (rendered === undefined) throw new Error('Missing generated schema: ' + filename);
      expect(() => assertNeutralObservationVocabulary(JSON.parse(rendered) as unknown))
        .not.toThrow();
    }
  });

  test('emits an explanation schema accepted by a standard JSON Schema validator', async () => {
    const { Ajv } = await import('ajv');
    const rendered = renderPublicSchemas().get('explanation.schema.json');
    if (rendered === undefined) throw new Error('Missing generated explanation schema');

    const ajv = new Ajv({ allErrors: true, strict: true });
    expect(() => ajv.compile(JSON.parse(rendered) as object)).not.toThrow();
  });
});
