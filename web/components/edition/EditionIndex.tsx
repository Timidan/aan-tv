import { Identifier } from '@/components/evidence/Identifier.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { Edition } from '@/lib/api/editorial.ts';

/**
 * The editorial index: approved Editions as designed covers rather than rows.
 *
 * An Edition is a human account, so its index is the one surface on this
 * product where display type and an editorial rhythm are the honest
 * presentation. What is designed here is the reading order — approval, title,
 * summary — and nothing else: no cover carries a figure, a chart or a count,
 * because an Edition's own numbers belong inside the Edition against the
 * evidence it was approved with.
 *
 * The Publication an Edition was approved against travels on every cover, so
 * following one keeps a reader inside that evidence and an Edition can never be
 * read as a statement about current evidence.
 */
export function EditionIndex({
  editions,
  editionHref,
  headingId = domId('edition-index'),
}: {
  readonly editions: readonly Edition[];
  readonly editionHref: (slug: string) => string;
  readonly headingId?: string;
}) {
  if (editions.length === 0) {
    return (
      <p className="sec-ink">
        {'This Publication carries no approved Edition. That is a complete answer: an Edition '
          + 'exists only once a named person has approved it against this evidence.'}
      </p>
    );
  }

  return (
    <ul className="edition-index" aria-labelledby={headingId}>
      {editions.map((edition) => (
        <li className="edition-cover" key={edition.editionId}>
          <a className="edition-cover-link" href={editionHref(edition.slug)}>
            <span className="cap edition-cover-kicker">
              <time dateTime={edition.approval.approvedAt}>{edition.approval.approvedAt}</time>
            </span>
            <span className="edition-cover-title">{edition.title}</span>
          </a>
          <p className="edition-cover-summary">{edition.summary}</p>
          <p className="cap edition-cover-approval">
            {'Approved by ' + edition.approval.approvedBy}
          </p>
          <p className="cap dev-only">
            {'Bound to '}
            <Identifier
              value={edition.evidencePublicationId}
              label="Evidence Publication"
              kind="proof"
            />
            {' · ' + String(edition.evidenceRefs.length) + ' evidence references'}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * The lead cover: the most recently approved Edition, at display scale.
 *
 * This is the Editions surface's instrument. An Edition is the one object on
 * this product written by a person, so the surface leads with the object itself
 * rather than with a chart about it. Nothing is selected by merit: the lead is
 * whichever Edition the Publication listed first, and the same cover appears
 * again in the index below in that same order.
 */
export function EditionLead({
  edition,
  editionHref,
}: {
  readonly edition: Edition | null;
  readonly editionHref: (slug: string) => string;
}) {
  if (edition === null) {
    // A Publication with no approved Edition still has a cover slot, and the
    // slot is drawn empty rather than left out. An unapproved evidence set is a
    // state of this surface, not a read that did not complete, and it should
    // look like the same instrument reading nothing.
    return (
      <figure className="edition-lead edition-lead-empty">
        <span className="cap edition-lead-kicker">No approved Edition</span>
        <figcaption className="edition-lead-summary">
          {'This Publication carries no approved Edition, so there is no cover to draw. An '
            + 'Edition exists only once a named person has approved it against this evidence.'}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="edition-lead">
      <a className="edition-lead-link" href={editionHref(edition.slug)}>
        <span className="cap edition-lead-kicker">
          {'Approved by ' + edition.approval.approvedBy}
          {' · '}
          <time dateTime={edition.approval.approvedAt}>{edition.approval.approvedAt}</time>
        </span>
        <span className="edition-lead-title">{edition.title}</span>
      </a>
      <figcaption className="edition-lead-summary">{edition.summary}</figcaption>
    </figure>
  );
}
