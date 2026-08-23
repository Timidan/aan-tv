import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { querySetSha256 } from '../../src/capture/index.js';
import { SourceCapabilityContractSchema } from '../../src/contracts/index.js';

const snapshotPath = resolve(
  import.meta.dirname,
  '../../../docs/source/snapshots/2026-08-23/probe-report.json',
);

describe('frozen live probe snapshot', () => {
  test('matches the executable query contract and capability schema', async () => {
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8')) as {
      query_set_sha256: string;
      source_health: string;
      activity_state: string;
      capability_contract: unknown;
    };

    expect(snapshot.query_set_sha256).toBe(querySetSha256());
    expect(snapshot.source_health).toBe('healthy');
    expect(snapshot.activity_state).toBe('quiet');
    expect(Value.Check(SourceCapabilityContractSchema, snapshot.capability_contract)).toBe(true);
  });
});
