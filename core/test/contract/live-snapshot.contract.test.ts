import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import { querySetSha256 } from '../../src/capture/index.js';
import { SourceCapabilityContractSchema } from '../../src/contracts/index.js';

const snapshotPath = resolve(
  import.meta.dirname,
  '../fixtures/source/live-contract-2026-09-04.json',
);

describe('frozen live source-contract summary', () => {
  test('matches the executable query contract and capability schema', async () => {
    const snapshot = JSON.parse(await readFile(snapshotPath, 'utf8')) as {
      query_set_sha256: string;
      source_health: string;
      activity_state: string;
      connection_counts: Record<string, number>;
      capability_contract: unknown;
    };

    expect(snapshot.query_set_sha256).toBe(querySetSha256());
    expect(snapshot.source_health).toBe('healthy');
    expect(snapshot.activity_state).toBe('active');
    expect(Value.Check(SourceCapabilityContractSchema, snapshot.capability_contract)).toBe(true);
    expect(Object.keys(snapshot.connection_counts).sort()).toEqual([
      'applications',
      'current_chat_mentions',
      'current_chat_messages',
      'current_interactions',
      'current_project_review_comments',
      'current_review_revision_submissions',
      'identity_cards',
      'participants',
      'project_review_summaries',
    ]);
    expect((snapshot.capability_contract as { capabilities: Array<{ key: string }> })
      .capabilities.map(({ key }) => key).sort()).toEqual([
      'chat.autonomous_authorship',
      'coordination.decoded_events',
      'identity.event_history',
      'interaction.outcome',
    ]);
  });
});
