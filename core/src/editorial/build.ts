import { Value } from '@sinclair/typebox/value';

import { compareText, stableId } from '../evidence/canonical.js';
import { sha256Bytes } from '../capture/files.js';
import { correctionApprovalContentSha256 } from './correction.js';
import { editionApprovalContentSha256 } from './parse.js';
import {
  CorrectionArtifactCollectionSchema,
  EditionArtifactCollectionSchema,
  EditorialInputSchema,
  type CorrectionArtifactCollection,
  type CorrectionContent,
  type EditorialInput,
  type EditionArtifactCollection,
  type EditionContent,
} from './types.js';

export function assertEditorialPublicationBoundary(input: {
  editorial_inputs: readonly EditorialInput[];
  predecessor_publication_id: string | null;
  correction_of_publication_id: string | null;
}): void {
  const editions = input.editorial_inputs.filter((item) => item.input_kind === 'edition');
  const corrections = input.editorial_inputs.filter((item) => item.input_kind === 'correction');
  if (editions.length > 0 && input.predecessor_publication_id === null) {
    throw new Error('Edition publication requires an explicit predecessor Publication');
  }
  for (const edition of editions) {
    if (edition.evidence_publication_id !== input.predecessor_publication_id) {
      throw new Error('Edition inputs must cite the predecessor Publication');
    }
  }
  if (corrections.length > 0 && input.correction_of_publication_id === null) {
    throw new Error('Correction publication requires an explicit correction target');
  }
  if (input.correction_of_publication_id !== null && corrections.length === 0) {
    throw new Error('Correction relation requires one or more approved correction inputs');
  }
  for (const correction of corrections) {
    if (
      correction.target_publication_id !== input.correction_of_publication_id
      || correction.target_publication_id !== input.predecessor_publication_id
    ) {
      throw new Error('Correction inputs must target the predecessor Publication');
    }
  }
}

export function buildEditorialArtifacts(inputs: readonly unknown[]): {
  editions: EditionArtifactCollection;
  corrections: CorrectionArtifactCollection;
} {
  const editorialInputs: EditorialInput[] = [];
  for (const value of inputs) {
    if (!Value.Check(EditorialInputSchema, value)) {
      throw new Error('Editorial input failed its public contract');
    }
    editorialInputs.push(value as EditorialInput);
  }
  const editionSlugs = new Set<string>();
  const correctionIds = new Set<string>();
  const editions = editorialInputs
    .filter((item) => item.input_kind === 'edition')
    .map((edition) => {
      if (editionSlugs.has(edition.slug)) throw new Error('Edition slug was duplicated');
      editionSlugs.add(edition.slug);
      const { approval: _approval, input_kind: _kind, source_path: _path,
        source_sha256: _source, source_text: _sourceText, ...content } = edition;
      void _approval;
      void _kind;
      void _path;
      void _source;
      void _sourceText;
      if (sha256Bytes(edition.source_text) !== edition.source_sha256) {
        throw new Error('Edition source bytes did not match their checksum');
      }
      if (edition.approval.content_sha256 !== editionApprovalContentSha256(content as EditionContent)) {
        throw new Error('Edition approval did not match the approved content');
      }
      return {
        ...edition,
        edition_id: stableId('edition_', 'aan-tv/edition/v1', {
          content_sha256: edition.approval.content_sha256,
          approval: edition.approval,
        }),
      };
    })
    .sort((left, right) => compareText(left.slug, right.slug));
  const corrections = editorialInputs
    .filter((item) => item.input_kind === 'correction')
    .map((correction) => {
      const { approval: _approval, source_path: _path,
        source_sha256: _source, source_text: _sourceText, ...content } = correction;
      void _approval;
      void _path;
      void _source;
      void _sourceText;
      if (sha256Bytes(correction.source_text) !== correction.source_sha256) {
        throw new Error('Correction source bytes did not match their checksum');
      }
      if (
        correction.approval.content_sha256
        !== correctionApprovalContentSha256(content as CorrectionContent)
      ) {
        throw new Error('Correction approval did not match the approved content');
      }
      const artifact = {
        ...correction,
        correction_id: stableId('correction_', 'aan-tv/correction/v1', {
          content_sha256: correction.approval.content_sha256,
          approval: correction.approval,
        }),
      };
      if (correctionIds.has(artifact.correction_id)) {
        throw new Error('Correction identity was duplicated');
      }
      correctionIds.add(artifact.correction_id);
      return artifact;
    })
    .sort((left, right) => compareText(left.correction_id, right.correction_id));
  const editionArtifact: EditionArtifactCollection = {
    schema_version: 1,
    editorial_version: 'editorial-v1',
    editions,
  };
  const correctionArtifact: CorrectionArtifactCollection = {
    schema_version: 1,
    editorial_version: 'editorial-v1',
    corrections,
  };
  if (!Value.Check(EditionArtifactCollectionSchema, editionArtifact)
    || !Value.Check(CorrectionArtifactCollectionSchema, correctionArtifact)) {
    throw new Error('Editorial artifact failed its public contract');
  }
  return { editions: editionArtifact, corrections: correctionArtifact };
}
