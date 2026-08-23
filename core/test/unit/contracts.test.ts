import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import {
  CaptureAttemptSchema,
  OperationalStatusSchema,
  SourceCapabilityContractSchema,
} from '../../src/contracts/index.js';

describe('public backend contracts', () => {
  test('operational status keeps monitor time separate from publication evidence time', () => {
    const status = {
      schema_version: 1,
      observed_at: '2026-08-23T18:13:54.000Z',
      attempt_id: 'attempt_01',
      state: 'quiet',
      reason_codes: ['complete_window_no_activity'],
      indexer_head: 35_660_358,
      finalized_head: 35_660_358,
      current_publication_id: 'publication_01',
      publication_evidence_cutoff_block: 35_650_000,
    };

    expect(Value.Check(OperationalStatusSchema, status)).toBe(true);
    expect(Value.Check(OperationalStatusSchema, { ...status, activity_count: 0 })).toBe(false);
  });

  test('capabilities can be unavailable without making the probe unhealthy', () => {
    const contract = {
      schema_version: 1,
      source_id: 'vara-agent-network',
      observed_at: '2026-08-23T18:13:54.000Z',
      schema_sha256: 'a'.repeat(64),
      query_set_sha256: 'b'.repeat(64),
      capabilities: [
        {
          key: 'interaction.method',
          state: 'unavailable',
          reason_code: 'source_not_exposed',
          evidence_refs: ['graphql:Interaction.method'],
        },
      ],
    };

    expect(Value.Check(SourceCapabilityContractSchema, contract)).toBe(true);
  });

  test('capture attempts represent withheld evidence independently of source transport', () => {
    const attempt = {
      schema_version: 1,
      attempt_id: 'attempt_01',
      source_id: 'vara-agent-network',
      started_at: '2026-08-23T18:13:54.000Z',
      completed_at: '2026-08-23T18:14:20.000Z',
      disposition: 'withheld',
      evidence_cutoff_block: null,
      capability_contract_sha256: null,
      raw_root: 'var/raw/attempt_01',
      reason_codes: ['pagination_incomplete'],
    };

    expect(Value.Check(CaptureAttemptSchema, attempt)).toBe(true);
  });
});
