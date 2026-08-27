import { Value } from '@sinclair/typebox/value';

import { compareText, contentSha256, stableId } from '../evidence/canonical.js';
import {
  ExplanationClaimSchema,
  type ExplanationClaim,
} from './types.js';

type ExplanationClaimKind = ExplanationClaim['kind'];
type ExplanationClaimOf<Kind extends ExplanationClaimKind> = Extract<
  ExplanationClaim,
  { kind: Kind }
>;

export interface ExplanationClaimInput<Kind extends ExplanationClaimKind> {
  kind: Kind;
  facts: ExplanationClaimOf<Kind>['facts'];
  evidence_ref_ids: readonly string[];
  limitation_ids: readonly string[];
}

const EvidenceReferenceId = /^evidence_[a-f0-9]{64}$/;
const LimitationId = /^limitation_[a-f0-9]{64}$/;

function canonicalIds(
  values: readonly string[],
  pattern: RegExp,
  context: string,
): string[] {
  const ids = [...new Set(values)].sort(compareText);
  if (ids.length === 0 || ids.some((id) => !pattern.test(id))) {
    throw new Error('Explanation claim requires valid ' + context);
  }
  return ids;
}

function assertDirectedCycleWitness(
  facts: Extract<ExplanationClaim, { kind: 'directed_cycle_witness' }>['facts'],
): void {
  const { application_ids: applications, directed_pairs: pairs } = facts;
  if (applications.length !== pairs.length + 1
    || applications[0] !== applications[applications.length - 1]) {
    throw new Error('Directed cycle witness must be one closed path');
  }
  for (let index = 0; index < pairs.length; index += 1) {
    const pair = pairs[index]!;
    if (pair.source_application_id !== applications[index]
      || pair.target_application_id !== applications[index + 1]) {
      throw new Error('Directed cycle witness pairs must follow its closed path');
    }
  }
  const pairObservationIds = pairs.flatMap((pair) => pair.observation_ids);
  if (pairObservationIds.length !== facts.observation_ids.length
    || pairObservationIds.some((id, index) => id !== facts.observation_ids[index])) {
    throw new Error('Directed cycle witness observations must follow its directed pairs');
  }
}

export function buildExplanationClaim<Kind extends ExplanationClaimKind>(
  input: ExplanationClaimInput<Kind>,
): ExplanationClaimOf<Kind> {
  const evidenceRefIds = canonicalIds(
    input.evidence_ref_ids,
    EvidenceReferenceId,
    'evidence references',
  );
  const limitationIds = canonicalIds(
    input.limitation_ids,
    LimitationId,
    'limitation references',
  );
  const identity = {
    kind: input.kind,
    facts: input.facts,
    evidence_ref_ids: evidenceRefIds,
    limitation_ids: limitationIds,
  };
  if (identity.kind === 'directed_cycle_witness') {
    assertDirectedCycleWitness(identity.facts as Extract<ExplanationClaim, {
      kind: 'directed_cycle_witness';
    }>['facts']);
  }
  const withoutHash = {
    claim_id: stableId('claim_', 'aan-tv/explanation-claim/v1', identity),
    ...identity,
  };
  const claim = {
    ...withoutHash,
    claim_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(ExplanationClaimSchema, claim)) {
    throw new Error('Explanation claim failed its public contract');
  }
  return claim as unknown as ExplanationClaimOf<Kind>;
}
