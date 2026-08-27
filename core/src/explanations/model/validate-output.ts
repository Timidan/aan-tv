import { Value } from '@sinclair/typebox/value';

import {
  ModelSelectionOutputSchema,
  ModelSelectionRequestSchema,
  type ModelSelectionOutput,
  type ModelSelectionRequest,
} from './interface.js';

function assertExactClaimSet(request: ModelSelectionRequest): void {
  const requestIds = request.required_claim_ids;
  const claimIds = request.claims.map((claim) => claim.claim_id);
  if (new Set(claimIds).size !== claimIds.length
    || requestIds.length !== claimIds.length
    || requestIds.some((claimId) => !claimIds.includes(claimId))) {
    throw new Error('Model selection request claim set was not canonical');
  }
}

export function validateModelSelectionOutput(
  request: ModelSelectionRequest,
  candidate: unknown,
): ModelSelectionOutput {
  if (!Value.Check(ModelSelectionRequestSchema, request)) {
    throw new Error('Model selection request failed its canonical contract');
  }
  assertExactClaimSet(request);
  if (!Value.Check(ModelSelectionOutputSchema, candidate)) {
    throw new Error('Model selection output failed its strict contract');
  }
  const output = candidate as ModelSelectionOutput;
  if (output.explanation_id !== request.explanation_id
    || output.explanation_sha256 !== request.explanation_sha256
    || output.audience !== request.audience) {
    throw new Error('Model selection output was not bound to the requested explanation');
  }
  if (!request.allowed_styles.includes(output.style)) {
    throw new Error('Model selection output used an unreviewed style');
  }
  if (output.ordered_claim_ids.length !== request.required_claim_ids.length
    || output.ordered_claim_ids.some(
      (claimId) => !request.required_claim_ids.includes(claimId),
    )) {
    throw new Error('Model selection output did not preserve the required claim set');
  }
  return output;
}
