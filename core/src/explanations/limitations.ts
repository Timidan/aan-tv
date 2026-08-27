import { Value } from '@sinclair/typebox/value';

import { compareText, stableId } from '../evidence/canonical.js';
import {
  EXPLANATION_LIMITATION_TEXT,
  ExplanationLimitationSchema,
  type ExplanationLimitation,
} from './types.js';

export type ExplanationLimitationCode = keyof typeof EXPLANATION_LIMITATION_TEXT;

const EvidenceReferenceId = /^evidence_[a-f0-9]{64}$/;

export function buildExplanationLimitation(
  code: ExplanationLimitationCode,
  evidenceReferenceIds: readonly string[],
): ExplanationLimitation {
  const evidenceRefIds = [...new Set(evidenceReferenceIds)].sort(compareText);
  if (evidenceRefIds.length === 0) {
    throw new Error('Explanation limitation requires evidence');
  }
  if (evidenceRefIds.some((referenceId) => !EvidenceReferenceId.test(referenceId))) {
    throw new Error('Explanation limitation received an invalid evidence reference ID');
  }
  const limitation = {
    limitation_id: stableId(
      'limitation_',
      'aan-tv/explanation-limitation/v1',
      { code, evidence_ref_ids: evidenceRefIds },
    ),
    code,
    text: EXPLANATION_LIMITATION_TEXT[code],
    evidence_ref_ids: evidenceRefIds,
  } as ExplanationLimitation;
  if (!Value.Check(ExplanationLimitationSchema, limitation)) {
    throw new Error('Explanation limitation failed its public contract');
  }
  return limitation;
}
