import { Value } from '@sinclair/typebox/value';

import { canonicalJson, compareText, contentSha256, stableId } from '../evidence/canonical.js';
import { buildExplanationClaim } from './claim-builder.js';
import {
  ExplanationMethodV1,
  explanationMethodContractSha256,
} from './derive.js';
import { buildExplanationEvidence } from './evidence.js';
import { buildExplanationLimitation } from './limitations.js';
import { renderExplanationViews } from './render.js';
import { compareExplanationClaims } from './ordering.js';
import {
  ExplanationArtifactSchema,
  assertNeutralExplanationVocabulary,
  type Explanation,
  type ExplanationArtifact,
  type ExplanationClaim,
  type ExplanationEvidence,
  type ExplanationLimitation,
} from './types.js';

function uniqueMap<Value extends { [Key in Id]: string }, Id extends keyof Value>(
  values: readonly Value[],
  id: Id,
  context: string,
): Map<string, Value> {
  const result = new Map<string, Value>();
  for (const value of values) {
    const key = value[id];
    if (result.has(key)) throw new Error(context + ' contained a duplicate ID: ' + key);
    result.set(key, value);
  }
  return result;
}

function validateEvidence(evidence: ExplanationEvidence): void {
  const body = Object.fromEntries(
    Object.entries(evidence).filter(([key]) => key !== 'evidence_ref_id'),
  );
  const rebuilt = buildExplanationEvidence(body as Parameters<typeof buildExplanationEvidence>[0]);
  if (canonicalJson(rebuilt) !== canonicalJson(evidence)) {
    throw new Error('Explanation evidence reference did not match canonical content');
  }
}

function validateLimitation(
  limitation: ExplanationLimitation,
  evidenceById: ReadonlyMap<string, ExplanationEvidence>,
): void {
  if (limitation.evidence_ref_ids.some((id) => !evidenceById.has(id))) {
    throw new Error('Explanation limitation referenced missing evidence');
  }
  const rebuilt = buildExplanationLimitation(
    limitation.code,
    limitation.evidence_ref_ids,
  );
  if (canonicalJson(rebuilt) !== canonicalJson(limitation)) {
    throw new Error('Explanation limitation did not match reviewed canonical content');
  }
}

function validateClaim(
  claim: ExplanationClaim,
  evidenceById: ReadonlyMap<string, ExplanationEvidence>,
  limitationById: ReadonlyMap<string, ExplanationLimitation>,
): void {
  if (claim.evidence_ref_ids.some((id) => !evidenceById.has(id))) {
    throw new Error('Explanation claim referenced missing evidence');
  }
  if (claim.limitation_ids.some((id) => !limitationById.has(id))) {
    throw new Error('Explanation claim referenced a missing limitation');
  }
  const rebuilt = buildExplanationClaim({
    kind: claim.kind,
    facts: claim.facts,
    evidence_ref_ids: claim.evidence_ref_ids,
    limitation_ids: claim.limitation_ids,
  } as never);
  if (canonicalJson(rebuilt) !== canonicalJson(claim)) {
    throw new Error('Explanation claim did not match canonical content');
  }
}

function subjectEvidenceMatches(
  explanation: Explanation,
  evidenceCatalog: readonly ExplanationEvidence[],
): boolean {
  const subject = explanation.subject;
  if (subject.kind === 'trace') {
    return evidenceCatalog.some((evidence) => (
      evidence.kind === 'trace'
      && evidence.trace_id === subject.trace_id
      && evidence.trace_sha256 === subject.trace_sha256
      && evidence.trace_kind === subject.trace_kind
      && evidence.window_kind === subject.window_kind
    ));
  }
  return evidenceCatalog.some((evidence) => (
    evidence.kind === 'capture_window'
    && evidence.window_id === subject.window_id
    && evidence.window_kind === subject.window_kind
    && evidence.start === subject.start
    && evidence.end === subject.end
  ));
}

function validateActorLabels(
  claim: ExplanationClaim,
  evidenceById: ReadonlyMap<string, ExplanationEvidence>,
): void {
  function visit(value: unknown): void {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (typeof record.address === 'string' && record.declared_label !== undefined) {
      const label = record.declared_label;
      if (label !== null && typeof label === 'object') {
        const labelRecord = label as Record<string, unknown>;
        const evidence = typeof labelRecord.evidence_ref_id === 'string'
          ? evidenceById.get(labelRecord.evidence_ref_id)
          : undefined;
        if (!evidence
          || evidence.kind !== 'registry_declaration'
          || evidence.program_id !== record.address
          || evidence.declared_handle !== labelRecord.value) {
          throw new Error('Explanation actor label did not match registry evidence');
        }
      }
    }
    for (const child of Object.values(record)) visit(child);
  }
  visit(claim.facts);
}

function subjectKey(explanation: Explanation): string {
  return explanation.subject.kind === 'trace'
    ? 'trace:' + explanation.subject.trace_id
    : 'network_window:' + explanation.subject.window_kind + ':' + explanation.subject.window_id;
}

function validateExplanation(explanation: Explanation): void {
  const evidenceById = uniqueMap(
    explanation.evidence_catalog,
    'evidence_ref_id',
    'Explanation evidence catalog',
  );
  const limitationById = uniqueMap(
    explanation.limitations,
    'limitation_id',
    'Explanation limitations',
  );
  uniqueMap(explanation.claims, 'claim_id', 'Explanation claims');
  const evidenceOrder = explanation.evidence_catalog.map((item) => item.evidence_ref_id);
  const limitationOrder = explanation.limitations.map((item) => item.limitation_id);
  const claimOrder = explanation.claims.map((item) => item.claim_id);
  const expectedClaimOrder = [...explanation.claims]
    .sort(compareExplanationClaims)
    .map((item) => item.claim_id);
  if (canonicalJson(evidenceOrder) !== canonicalJson([...evidenceOrder].sort(compareText))
    || canonicalJson(limitationOrder)
      !== canonicalJson([...limitationOrder].sort(compareText))
    || canonicalJson(claimOrder) !== canonicalJson(expectedClaimOrder)) {
    throw new Error('Explanation catalogs were not in canonical order');
  }
  for (const evidence of explanation.evidence_catalog) validateEvidence(evidence);
  for (const limitation of explanation.limitations) {
    validateLimitation(limitation, evidenceById);
  }
  for (const claim of explanation.claims) {
    validateClaim(claim, evidenceById, limitationById);
    validateActorLabels(claim, evidenceById);
  }
  const usedEvidence = new Set([
    ...explanation.limitations.flatMap((limitation) => limitation.evidence_ref_ids),
    ...explanation.claims.flatMap((claim) => claim.evidence_ref_ids),
  ]);
  const usedLimitations = new Set(
    explanation.claims.flatMap((claim) => claim.limitation_ids),
  );
  if (explanation.evidence_catalog.some(
    (evidence) => !usedEvidence.has(evidence.evidence_ref_id),
  )) {
    throw new Error('Explanation evidence catalog contained an unused reference');
  }
  if (explanation.limitations.some(
    (limitation) => !usedLimitations.has(limitation.limitation_id),
  )) {
    throw new Error('Explanation contained an unused limitation');
  }
  if (!subjectEvidenceMatches(explanation, explanation.evidence_catalog)) {
    throw new Error('Explanation subject did not match its evidence catalog');
  }
  const canonicalViews = renderExplanationViews({
    subject_kind: explanation.subject.kind,
    claims: explanation.claims,
  });
  if (canonicalJson(canonicalViews) !== canonicalJson(explanation.views)) {
    throw new Error('Explanation rendered views did not match canonical templates');
  }
  const claimIds = new Set(explanation.claims.map((claim) => claim.claim_id));
  const normalRendered = new Set(
    Object.values(explanation.views.normal_user.sections)
      .flatMap((sentences) => sentences.map((sentence) => sentence.claim_id)),
  );
  const developerRendered = new Set(
    Object.values(explanation.views.developer.sections)
      .flatMap((sentences) => sentences.map((sentence) => sentence.claim_id)),
  );
  if ([...claimIds].some((claimId) => (
    !normalRendered.has(claimId) || !developerRendered.has(claimId)
  ))) {
    throw new Error('Explanation view omitted a canonical claim');
  }
  assertNeutralExplanationVocabulary({
    subject: explanation.subject,
    limitations: explanation.limitations,
    claims: explanation.claims,
  });
  const identity = {
    subject: explanation.subject,
    evidence_catalog: explanation.evidence_catalog,
    limitations: explanation.limitations,
    claims: explanation.claims,
  };
  const expectedId = stableId('explanation_', 'aan-tv/explanation/v1', identity);
  const { explanation_sha256: hash, ...withoutHash } = explanation;
  if (explanation.explanation_id !== expectedId || contentSha256(withoutHash) !== hash) {
    throw new Error('Explanation identity or hash did not match canonical content');
  }
}

export function validateExplanationArtifact(candidate: unknown): ExplanationArtifact {
  if (!Value.Check(ExplanationArtifactSchema, candidate)) {
    throw new Error('Explanation artifact failed its public contract');
  }
  const artifact = candidate as ExplanationArtifact;
  if (artifact.explanation_method_version !== ExplanationMethodV1.method_version
    || artifact.method_config_sha256 !== explanationMethodContractSha256) {
    throw new Error('Explanation artifact used an unreviewed method');
  }
  const expectedInputHash = contentSha256({
    method_config_sha256: artifact.method_config_sha256,
    normalization_input_sha256: artifact.normalization_input_sha256,
    trace_semantic_sha256: artifact.trace_semantic_sha256,
    observation_semantic_sha256: artifact.observation_semantic_sha256,
    capability_contract_sha256: artifact.capability_contract_sha256,
    coverage_contract_sha256: artifact.coverage_contract_sha256,
  });
  if (artifact.explanation_input_sha256 !== expectedInputHash) {
    throw new Error('Explanation artifact input identity did not match its anchors');
  }
  const subjectKeys = artifact.explanations.map(subjectKey);
  if (new Set(subjectKeys).size !== subjectKeys.length
    || canonicalJson(subjectKeys) !== canonicalJson([...subjectKeys].sort(compareText))) {
    throw new Error('Explanation artifact subjects were not unique and canonical');
  }
  for (const explanation of artifact.explanations) validateExplanation(explanation);
  const { semantic_sha256: hash, ...withoutHash } = artifact;
  if (contentSha256(withoutHash) !== hash) {
    throw new Error('Explanation artifact hash did not match canonical content');
  }
  return artifact;
}
