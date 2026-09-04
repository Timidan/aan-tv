import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { Edition } from '@/lib/api/editorial.ts';

/**
 * What an Edition is, stated before the Edition is read.
 *
 * An Edition is one person's account, approved by a named person at a named
 * time, bound to exactly one evidence Publication. That binding is the whole
 * point: the account cannot quietly acquire newer evidence, and a reader can
 * always ask what the author was looking at.
 *
 * Human interpretation and machine-derived evidence are labelled apart
 * everywhere. Nothing in an Edition changes what a Publication says.
 */

/**
 * The same boundary at orientation length.
 *
 * The Editions index states it in the Control Room frame, where the deck is one
 * short orientation rather than the full statement the Edition itself carries.
 * It keeps every load-bearing part: human interpretation, one Publication, a
 * named approver, per-claim references, and that it adds no evidence.
 */
export const EDITION_BOUNDARY_BRIEF =
  'An Edition is human interpretation: bound to one evidence Publication, approved by a named '
  + 'person, referenced claim by claim. It adds no evidence and changes nothing that Publication '
  + 'says.';

export const EDITION_BOUNDARY =
  'An Edition is human interpretation. It is bound to one evidence Publication, approved by a named person, and every factual statement in it carries a reference into that Publication. It does not add evidence, and it does not change what the Publication says.';

export function EditionHeader({
  edition,
  publicationHref,
  headingId = domId('edition-boundary'),
}: {
  readonly edition: Edition;
  /** Links the evidence Publication to a surface pinned to it. */
  readonly publicationHref?: ((publicationId: string) => string) | undefined;
  readonly headingId?: string;
}) {
  const evidencePublication = publicationHref === undefined
    ? (
      <Identifier
        value={edition.evidencePublicationId}
        label="Evidence Publication"
        kind="proof"
      />
    )
    : (
      <a href={publicationHref(edition.evidencePublicationId)}>
        <Identifier
          value={edition.evidencePublicationId}
          label="Evidence Publication"
          kind="proof"
        />
      </a>
    );

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Publication boundary and approval</h2>
        <p className="sec-ink prose">{EDITION_BOUNDARY}</p>
      </div>

      <KeyValueList
        columns
        entries={[
          { term: 'Evidence Publication', value: evidencePublication },
          {
            term: 'Approved by',
            value: edition.approval.approvedBy,
          },
          {
            term: 'Approved at',
            value: (
              <time dateTime={edition.approval.approvedAt}>{edition.approval.approvedAt}</time>
            ),
          },
          {
            term: edition.authors.length === 1 ? 'Author' : 'Authors',
            value: edition.authors.join(', '),
          },
          {
            term: 'Approved content · SHA-256',
            value: (
              <Identifier
                value={edition.approval.contentSha256}
                label="Approved content hash"
                kind="proof"
              />
            ),
            developerOnly: true,
          },
          {
            term: 'Edition source · SHA-256',
            value: (
              <Identifier
                value={edition.sourceSha256}
                label="Edition source hash"
                kind="proof"
              />
            ),
            developerOnly: true,
          },
          {
            term: 'Edition source path',
            value: edition.sourcePath,
            developerOnly: true,
          },
          {
            term: 'Edition ID',
            value: <Identifier value={edition.editionId} label="Edition ID" />,
            developerOnly: true,
          },
        ]}
      />
    </section>
  );
}
