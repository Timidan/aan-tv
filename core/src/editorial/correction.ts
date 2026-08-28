import { createHash } from 'node:crypto';

import { Value } from '@sinclair/typebox/value';

import { canonicalJson } from '../evidence/canonical.js';
import {
  CorrectionContentSchema,
  CorrectionSourceSchema,
  EditorialApprovalSchema,
  type CorrectionContent,
  type CorrectionSource,
  type EditorialApproval,
} from './types.js';

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function correctionApprovalContentSha256(content: CorrectionContent): string {
  if (!Value.Check(CorrectionContentSchema, content)) {
    throw new Error('Correction content failed its public contract');
  }
  return sha256(canonicalJson(content));
}

export function parseCorrectionJson(source: string, sourcePath: string): CorrectionSource {
  if (source.includes('\r')) throw new Error('Correction source must use LF line endings');
  let raw: unknown;
  try {
    raw = JSON.parse(source) as unknown;
  } catch {
    throw new Error('Correction source was not valid JSON');
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Correction source was not an object');
  }
  const { approval, ...contentValue } = raw as Record<string, unknown> & {
    approval?: EditorialApproval;
  };
  if (!Value.Check(CorrectionContentSchema, contentValue)) {
    throw new Error('Correction content failed its public contract');
  }
  const content = contentValue as CorrectionContent;
  const labels = new Set<string>();
  for (const reference of content.evidence_refs) {
    if (reference.publication_id !== content.target_publication_id) {
      throw new Error('Correction references must resolve to the target Publication');
    }
    if (labels.has(reference.label)) throw new Error('Correction evidence label was duplicated');
    labels.add(reference.label);
  }
  if (!Value.Check(EditorialApprovalSchema, approval)) {
    throw new Error('Correction approval failed its public contract');
  }
  if (approval.content_sha256 !== correctionApprovalContentSha256(content)) {
    throw new Error('Correction approval did not match the approved content');
  }
  const correction: CorrectionSource = {
    ...content,
    source_path: sourcePath,
    source_sha256: sha256(source),
    source_text: source,
    approval,
  };
  if (!Value.Check(CorrectionSourceSchema, correction)) {
    throw new Error('Correction source failed its public contract');
  }
  return correction;
}
