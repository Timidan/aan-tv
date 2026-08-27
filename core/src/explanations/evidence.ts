import { Value } from '@sinclair/typebox/value';

import { stableId } from '../evidence/canonical.js';
import {
  ExplanationEvidenceSchema,
  type ExplanationEvidence,
} from './types.js';

type WithoutEvidenceId<Value> = Value extends unknown
  ? Omit<Value, 'evidence_ref_id'>
  : never;

export type ExplanationEvidenceInput = WithoutEvidenceId<ExplanationEvidence>;

export function buildExplanationEvidence(
  input: ExplanationEvidenceInput,
): ExplanationEvidence {
  const evidence = {
    evidence_ref_id: stableId(
      'evidence_',
      'aan-tv/explanation-evidence/v1',
      input,
    ),
    ...input,
  };
  if (!Value.Check(ExplanationEvidenceSchema, evidence)) {
    throw new Error('Explanation evidence failed its public contract');
  }
  return evidence as ExplanationEvidence;
}
