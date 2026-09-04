import type { AudienceKind } from '@/lib/explanation/model.ts';

import {
  asArray,
  asEvidenceTimestamp,
  asLiteral,
  asNullableString,
  asObject,
  asPublicationId,
  asSha256,
  asString,
  asStringArray,
  field,
} from './narrow.ts';
import type { Page } from './observation.ts';

/**
 * Editions and corrections.
 *
 * An Edition is human interpretation bound to exactly one evidence
 * Publication, approved by a named person at a named time, with every factual
 * claim carrying an evidence reference into that Publication. It never widens
 * what the evidence says; it says what a person concluded from it, and the two
 * are labelled apart.
 *
 * A correction is immutable in the same way. It names the Publication it
 * corrects and the Publication that supersedes it. The original bytes are never
 * edited, so a correction adds a record rather than rewriting one.
 */

export type EvidenceRefKind =
  | 'agent'
  | 'observation'
  | 'trace'
  | 'context_cluster'
  | 'signal'
  | 'explanation';

export const EVIDENCE_REF_KINDS: readonly EvidenceRefKind[] = [
  'agent',
  'observation',
  'trace',
  'context_cluster',
  'signal',
  'explanation',
];

/** A reference from human copy into one record inside one Publication. */
export type EditorialEvidenceRef = {
  readonly kind: EvidenceRefKind;
  readonly id: string;
  readonly label: string;
  readonly publicationId: string;
};

/** Who approved this, when, and over which exact bytes. */
export type Approval = {
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly contentSha256: string;
};

export type Edition = {
  readonly editionId: string;
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly authors: readonly string[];
  readonly bodyMarkdown: string;
  readonly sourcePath: string;
  readonly sourceSha256: string;
  readonly evidencePublicationId: string;
  readonly approval: Approval;
  readonly evidenceRefs: readonly EditorialEvidenceRef[];
  readonly summaryRefs: readonly string[];
};

export type CorrectionReason =
  | 'data_error'
  | 'method_error'
  | 'editorial_error'
  | 'source_revision'
  | 'other';

export const CORRECTION_REASONS: readonly CorrectionReason[] = [
  'data_error',
  'method_error',
  'editorial_error',
  'source_revision',
  'other',
];

/** What each correction reason means, in the product's own words. */
export const CORRECTION_REASON_TEXT: Readonly<Record<CorrectionReason, string>> = {
  data_error: 'A value in the corrected Publication did not match its own captured inputs.',
  method_error: 'The Method produced a result its own rules do not support.',
  editorial_error: 'Human copy stated something its evidence references do not carry.',
  source_revision: 'The source changed what it reports about a record already published.',
  other: 'A reason outside the four named categories. The record says which.',
};

export type Correction = {
  readonly correctionId: string;
  readonly summary: string;
  readonly reason: CorrectionReason;
  readonly targetPublicationId: string;
  readonly disputeCaseId: string | null;
  readonly sourcePath: string;
  readonly sourceSha256: string;
  readonly sourceText: string;
  readonly approval: Approval;
  readonly evidenceRefs: readonly EditorialEvidenceRef[];
};

function parseApproval(value: unknown, path: string): Approval {
  const source = asObject(value, path);
  return {
    approvedBy: asString(field(source, 'approved_by', path), path + '.approved_by'),
    approvedAt: asEvidenceTimestamp(field(source, 'approved_at', path), path + '.approved_at'),
    contentSha256: asSha256(field(source, 'content_sha256', path), path + '.content_sha256'),
  };
}

function parseEvidenceRefs(value: unknown, path: string): readonly EditorialEvidenceRef[] {
  return asArray(value, path).map((entry, index) => {
    const entryPath = path + '[' + String(index) + ']';
    const record = asObject(entry, entryPath);
    return {
      kind: asLiteral(field(record, 'kind', entryPath), EVIDENCE_REF_KINDS, entryPath + '.kind'),
      id: asString(field(record, 'id', entryPath), entryPath + '.id'),
      label: asString(field(record, 'label', entryPath), entryPath + '.label'),
      publicationId: asPublicationId(
        field(record, 'publication_id', entryPath),
        entryPath + '.publication_id',
      ),
    };
  });
}

export function parseEdition(value: unknown, path = 'response.data'): Edition {
  const source = asObject(value, path);
  return {
    editionId: asString(field(source, 'edition_id', path), path + '.edition_id'),
    slug: asString(field(source, 'slug', path), path + '.slug'),
    title: asString(field(source, 'title', path), path + '.title'),
    summary: asString(field(source, 'summary', path), path + '.summary'),
    authors: asStringArray(field(source, 'authors', path), path + '.authors'),
    bodyMarkdown: asString(field(source, 'body_markdown', path), path + '.body_markdown'),
    sourcePath: asString(field(source, 'source_path', path), path + '.source_path'),
    sourceSha256: asSha256(field(source, 'source_sha256', path), path + '.source_sha256'),
    evidencePublicationId: asPublicationId(
      field(source, 'evidence_publication_id', path),
      path + '.evidence_publication_id',
    ),
    approval: parseApproval(field(source, 'approval', path), path + '.approval'),
    evidenceRefs: parseEvidenceRefs(
      field(source, 'evidence_refs', path),
      path + '.evidence_refs',
    ),
    summaryRefs: asStringArray(field(source, 'summary_refs', path), path + '.summary_refs'),
  };
}

/** `data` of `GET /v1/editions`. */
export function parseEditionPage(value: unknown, path = 'response.data'): Page<Edition> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseEdition(entry, path + '.items[' + String(index) + ']')),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

export function parseCorrection(value: unknown, path: string): Correction {
  const source = asObject(value, path);
  return {
    correctionId: asString(field(source, 'correction_id', path), path + '.correction_id'),
    summary: asString(field(source, 'summary', path), path + '.summary'),
    reason: asLiteral(field(source, 'reason', path), CORRECTION_REASONS, path + '.reason'),
    targetPublicationId: asPublicationId(
      field(source, 'target_publication_id', path),
      path + '.target_publication_id',
    ),
    disputeCaseId: asNullableString(
      field(source, 'dispute_case_id', path),
      path + '.dispute_case_id',
    ),
    sourcePath: asString(field(source, 'source_path', path), path + '.source_path'),
    sourceSha256: asSha256(field(source, 'source_sha256', path), path + '.source_sha256'),
    sourceText: asString(field(source, 'source_text', path), path + '.source_text'),
    approval: parseApproval(field(source, 'approval', path), path + '.approval'),
    evidenceRefs: parseEvidenceRefs(
      field(source, 'evidence_refs', path),
      path + '.evidence_refs',
    ),
  };
}

/** `data` of `GET /v1/corrections`. */
export function parseCorrectionPage(value: unknown, path = 'response.data'): Page<Correction> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseCorrection(entry, path + '.items[' + String(index) + ']')),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

/**
 * Where an evidence reference points on this site.
 *
 * A reference always carries its own Publication, so every link is pinned. A
 * reader following one from an Edition lands inside the same Publication the
 * Edition was approved against, never inside whatever is current now.
 */
/**
 * Where a reference resolves, or nothing.
 *
 * A reference is linked only when this package has a surface that reads that
 * exact record and honours the pin. An observation has none: `/tape` reads a
 * cursor and a limit, so a link naming one observation would land a reader on
 * the first page of the whole Tape while looking navigable. The reference is
 * still listed, with its identifier, because dropping it would hide evidence
 * that a piece of human copy actually names.
 */
export function evidenceRefHref(
  ref: EditorialEvidenceRef,
  audience?: AudienceKind,
): string | null {
  const path = ref.kind === 'agent'
    ? '/agents/' + encodeURIComponent(ref.id)
    : ref.kind === 'trace' || ref.kind === 'context_cluster'
    ? '/interactions/' + encodeURIComponent(ref.id)
    : null;
  if (path === null) return null;

  // The reference pins its own Publication rather than the reader's, which is
  // the point: it lands them inside the evidence the copy was approved against.
  // The projection is the reader's own and is carried, so following a reference
  // does not quietly return a developer to the normal-user density.
  const query = new URLSearchParams({ publication: ref.publicationId });
  if (audience === 'developer') query.set('view', 'developer');
  return path + '?' + query.toString();
}
