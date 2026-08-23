import { Value } from '@sinclair/typebox/value';
import { describe, expect, test } from 'vitest';

import {
  AvailabilityReasonCodeSchema,
  IdentityCoverageContract,
  IdentitySnapshotSchema,
  identityCoverageContractBytes,
  identityCoverageContractSha256,
  sourceCoverageRules,
} from '../../src/identity/index.js';

describe('identity public contract', () => {
  test('uses one shared explicit availability vocabulary', () => {
    for (const reason of [
      'source_not_exposed',
      'source_not_populated',
      'idl_unverified',
      'not_applicable',
      'ambiguous',
      'adapter_error',
    ]) {
      expect(Value.Check(AvailabilityReasonCodeSchema, reason)).toBe(true);
    }
    expect(Value.Check(AvailabilityReasonCodeSchema, 'unknown')).toBe(false);
  });

  test('coverage rules validate without manufacturing excluded counts', async () => {
    const coverage = sourceCoverageRules();
    expect(coverage).toHaveLength(3);
    expect(coverage.every((rule) => rule.observed_count === null)).toBe(true);
    expect(Value.Check(IdentitySnapshotSchema, {
      schema_version: 1,
      method_version: 'identity-v1',
      attempt_id: 'fixture',
      source_id: 'vara-agent-network',
      registry_snapshot_semantics: 'current_at_capture',
      network_program_id: '0x' + 'a'.repeat(64),
      source_schema_sha256: '1'.repeat(64),
      source_query_set_sha256: '2'.repeat(64),
      capability_contract_sha256: '3'.repeat(64),
      capture_inventory_sha256: '4'.repeat(64),
      capture_report_sha256: '5'.repeat(64),
      coverage_contract_sha256: identityCoverageContractSha256,
      declaration_count: 0,
      input_sha256: '0'.repeat(64),
      declarations: [],
      coverage,
    })).toBe(true);
    const contractBytes = identityCoverageContractBytes();
    expect(contractBytes.byteLength).toBeGreaterThan(0);
    expect(await readFile(new URL('../../contracts/identity-coverage-v1.json', import.meta.url)))
      .toEqual(contractBytes);
  });

  test('keeps the coverage contract and canonical bytes runtime-immutable', () => {
    const contract = IdentityCoverageContract as unknown as {
      rules: Array<{ reason_code: string; evidence_refs: string[] }>;
    };
    expect(() => { contract.rules[0]!.reason_code = 'rewritten'; }).toThrow(TypeError);
    expect(() => contract.rules[0]!.evidence_refs.push('rewritten')).toThrow(TypeError);

    const first = identityCoverageContractBytes();
    const original = first[0];
    first[0] = original === 0 ? 1 : 0;
    expect(identityCoverageContractBytes()[0]).toBe(original);
    expect(identityCoverageContractSha256).toMatch(/^[a-f0-9]{64}$/);
  });
});
import { readFile } from 'node:fs/promises';
