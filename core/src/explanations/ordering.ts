import { compareText } from '../evidence/canonical.js';
import type { ExplanationClaim } from './types.js';

export const ExplanationClaimKindOrder: Readonly<Record<ExplanationClaim['kind'], number>> = {
  trace_overview: 0,
  queued_observation: 1,
  fan_out: 2,
  fan_in: 3,
  directed_cycle_witness: 4,
  repeated_directed_pair: 5,
  unknown_participant: 6,
  context_grouping: 7,
  window_summary: 8,
  quiet_window: 9,
  weak_components: 10,
  same_declared_owner: 11,
  expression_unavailable: 12,
};

function semanticKey(claim: ExplanationClaim): string {
  switch (claim.kind) {
    case 'queued_observation':
      return claim.facts.observed_at + '\0' + claim.facts.observation_id;
    case 'fan_out':
      return claim.facts.source.address;
    case 'fan_in':
      return claim.facts.target.address;
    case 'directed_cycle_witness':
      return claim.facts.application_ids.join('\0');
    case 'repeated_directed_pair':
      return claim.facts.source.address + '\0' + claim.facts.target.address;
    case 'unknown_participant':
      return claim.facts.actor.address;
    case 'same_declared_owner':
      return claim.facts.observation_id;
    case 'expression_unavailable':
      return claim.facts.metric;
    default:
      return claim.claim_id;
  }
}

export function compareExplanationClaims(
  left: ExplanationClaim,
  right: ExplanationClaim,
): number {
  return ExplanationClaimKindOrder[left.kind] - ExplanationClaimKindOrder[right.kind]
    || compareText(semanticKey(left), semanticKey(right))
    || compareText(left.claim_id, right.claim_id);
}
