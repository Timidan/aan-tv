import 'server-only';

import { parseProgramPage, type Program } from './activity.ts';
import type { Page } from './observation.ts';
import type { EvidenceEnvelope, PublicationSelection } from './model.ts';
import { readEvidence } from './read.ts';
import { ok, unavailable, type ReadResult } from './result.ts';

/**
 * The whole Programs collection of one Publication.
 *
 * The landing draws one mark per registered program and the register lists
 * every one, so a page of twenty-five is not the register. The pages are read
 * in the order the interface lists them and joined without reordering. Every
 * page is pinned to the same Publication by `readEvidence`, and the envelope
 * returned is the first page's, whose clock and windows the others share.
 */
const PAGE_LIMIT = 100;

/** Enough pages for the registries this product reads. A larger one says so. */
const MAX_PAGES = 40;

export async function readAllPrograms(
  selection: PublicationSelection,
): Promise<ReadResult<EvidenceEnvelope<readonly Program[]>>> {
  const items: Program[] = [];
  let first: EvidenceEnvelope<Page<Program>> | null = null;
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result: ReadResult<EvidenceEnvelope<Page<Program>>> = await readEvidence(
      'listPrograms',
      selection,
      parseProgramPage,
      { query: { limit: String(PAGE_LIMIT), ...(cursor === null ? {} : { cursor }) } },
    );
    if (result.state !== 'ok') return result;
    first ??= result.value;
    items.push(...result.value.data.items);
    cursor = result.value.data.nextCursor;
    if (cursor === null) {
      return ok({
        publicationId: first.publicationId,
        evidence: first.evidence,
        source: first.source,
        provenance: first.provenance,
        data: items,
      });
    }
  }
  return unavailable(
    'unexpected',
    'The Programs collection did not end within ' + String(MAX_PAGES * PAGE_LIMIT)
      + ' records, so it was not read as a whole.',
  );
}
