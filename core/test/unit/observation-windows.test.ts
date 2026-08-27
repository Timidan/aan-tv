import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, test } from 'vitest';

import { normalizeAcceptedCapture } from '../../src/evidence/normalize.js';
import {
  ObservationMethodV1,
  assertObservationWindows,
  observationMethodContractSha256,
} from '../../src/observations/windows.js';
import { createDerivationCapture } from '../helpers/derivation-fixture.js';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('Observation Method v1 windows', () => {
  test('asserts the frozen two-window boundary instead of re-windowing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-windows-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    const normalization = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(assertObservationWindows(
      normalization,
      '2026-08-23T18:05:14.000Z',
    )).toEqual({
      current: {
        window_kind: 'current',
        start: '2026-08-09T18:05:14.000Z',
        end: '2026-08-23T18:05:14.000Z',
        duration_ms: 1_209_600_000,
        interval_semantics: 'half_open',
      },
      previous: {
        window_kind: 'previous',
        start: '2026-07-26T18:05:14.000Z',
        end: '2026-08-09T18:05:14.000Z',
        duration_ms: 1_209_600_000,
        interval_semantics: 'half_open',
      },
    });
    expect(ObservationMethodV1.window_duration_ms).toBe(1_209_600_000);
    expect(observationMethodContractSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  test('rejects a different cutoff rather than pretending the frozen input covers it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-observation-cutoff-'));
    roots.push(root);
    const fixture = await createDerivationCapture({ state_root: root });
    const normalization = await normalizeAcceptedCapture({
      database_path: fixture.database_path,
      attempt_id: fixture.attempt_id,
    });

    expect(() => assertObservationWindows(
      normalization,
      '2026-08-23T18:05:15.000Z',
    )).toThrow('cutoff must exactly match');
  });
});
