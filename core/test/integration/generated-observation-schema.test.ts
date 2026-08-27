import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv } from 'ajv';
import { afterEach, describe, expect, test } from 'vitest';

import { renderPublicSchemas } from '../../scripts/generate-schemas.js';
import { deriveAndPersistObservations } from '../../src/observations/derive.js';
import { createDerivationCapture } from '../helpers/derivation-fixture.js';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function parsedSchema(schemas: Map<string, string>, filename: string): object {
  const rendered = schemas.get(filename);
  if (rendered === undefined) throw new Error('Missing generated schema: ' + filename);
  return JSON.parse(rendered) as object;
}

describe('generated observation contracts under a standard JSON Schema validator', () => {
  test('accepts real artifacts and rejects fabricated measured expression', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-generated-observation-schema-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    const result = await deriveAndPersistObservations({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
      cutoff_at: '2026-08-23T18:05:14.000Z',
    });
    const schemas = renderPublicSchemas();
    const ajv = new Ajv({ allErrors: true, strict: true });
    const validateSignals = ajv.compile(parsedSchema(schemas, 'signals.schema.json'));
    const validateNetwork = ajv.compile(parsedSchema(schemas, 'network-snapshot.schema.json'));

    expect(
      validateSignals(result.artifact.signals),
      ajv.errorsText(validateSignals.errors, { separator: '\n' }),
    ).toBe(true);
    expect(
      validateNetwork(result.artifact.network_snapshot),
      ajv.errorsText(validateNetwork.errors, { separator: '\n' }),
    ).toBe(true);

    const expressionIndex = result.artifact.signals.signals.findIndex((signal) => (
      signal.family === 'expression'
      && signal.metric === 'chat_messages'
      && signal.window_kind === 'current'
    ));
    expect(expressionIndex).toBeGreaterThanOrEqual(0);
    const expression = result.artifact.signals.signals[expressionIndex]!;
    const fabricated = {
      ...result.artifact.signals,
      signals: result.artifact.signals.signals.map((signal, index) => index === expressionIndex
        ? {
            ...expression,
            state: 'measured',
            measure: { kind: 'count', value: 0, numerator: 0, denominator: null },
            membership_set_sha256: '0'.repeat(64),
            accounting: { candidate_count: 0, included_count: 0, exclusions: [] },
          }
        : signal),
    };
    expect(validateSignals(fabricated)).toBe(false);
  });
});
