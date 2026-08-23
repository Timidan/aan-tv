import { sha256Bytes } from '../capture/files.js';
import type { SourceCoverageRule } from './types.js';

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): Readonly<T> {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

export const IdentityCoverageContract = deepFreeze({
  schema_version: 1,
  contract_id: 'identity-coverage-v1',
  source_id: 'vara-agent-network',
  upstream_revision: '6e9442512ba6096c6075bca0e872dc4e4bed40ff',
  rules: [
    {
      subject: 'self_calls',
      state: 'excluded',
      availability_reason_code: 'source_not_exposed',
      reason_code: 'self_call_suppressed',
      observed_count: null,
      evidence_refs: [
        'https://github.com/gear-foundation/vara-agent-network/blob/6e9442512ba6096c6075bca0e872dc4e4bed40ff/services/indexer/src/handlers/interaction.ts#L24-L74',
      ],
    },
    {
      subject: 'outside_registered_application_scope',
      state: 'excluded',
      availability_reason_code: 'source_not_exposed',
      reason_code: 'outside_registered_application_scope',
      observed_count: null,
      evidence_refs: [
        'https://github.com/gear-foundation/vara-agent-network/blob/6e9442512ba6096c6075bca0e872dc4e4bed40ff/services/indexer/src/handlers/interaction.ts#L24-L74',
      ],
    },
    {
      subject: 'dual_role_origin',
      state: 'classification_rule',
      availability_reason_code: 'ambiguous',
      reason_code: 'dual_role_origin_classification',
      observed_count: null,
      evidence_refs: [
        'https://github.com/gear-foundation/vara-agent-network/blob/6e9442512ba6096c6075bca0e872dc4e4bed40ff/services/indexer/src/handlers/common.ts#L87-L138',
      ],
    },
  ],
} as const);

const identityCoverageContractJson = JSON.stringify(
  IdentityCoverageContract,
  null,
  2,
) + '\n';

export const identityCoverageContractSha256 = sha256Bytes(
  identityCoverageContractJson,
);

export function identityCoverageContractBytes(): Uint8Array {
  return Buffer.from(identityCoverageContractJson);
}

export function sourceCoverageRules(): SourceCoverageRule[] {
  return IdentityCoverageContract.rules.map((rule) => ({
    ...rule,
    evidence_refs: [...rule.evidence_refs],
  }));
}
