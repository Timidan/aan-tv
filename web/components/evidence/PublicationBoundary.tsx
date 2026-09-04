import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList, type KeyValueEntry } from '@/components/evidence/KeyValueList.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceClock, PublicationSelection } from '@/lib/api/model.ts';

/**
 * The Publication a view is bound to, stated before any claim is read.
 *
 * Every count, window and hash on a surface that includes this block comes from
 * this one Publication directory: written once, signed, never edited. Changing
 * a control on the page does not change which Publication is being read.
 */
export function PublicationBoundary({
  selection,
  evidence,
  headingId = domId('publication'),
}: {
  readonly selection: PublicationSelection;
  readonly evidence: EvidenceClock;
  readonly headingId?: string;
}) {
  const entries: readonly KeyValueEntry[] = [
    { term: 'Source', value: evidence.sourceId },
    {
      term: 'Attempt',
      value: <Identifier value={evidence.attemptId} label="Capture attempt" />,
    },
    {
      term: 'Evidence window (half-open)',
      value: (
        <span className="window-line">
          <span>
            {'[ '}
            <time dateTime={evidence.windows.current.start}>
              {evidence.windows.current.start}
            </time>
          </span>
          <span>
            {'→ '}
            <time dateTime={evidence.windows.current.end}>{evidence.windows.current.end}</time>
            {' )'}
          </span>
        </span>
      ),
    },
    {
      term: 'Comparison window (half-open)',
      value: (
        <span className="window-line">
          <span>
            {'[ '}
            <time dateTime={evidence.windows.previous.start}>
              {evidence.windows.previous.start}
            </time>
          </span>
          <span>
            {'→ '}
            <time dateTime={evidence.windows.previous.end}>{evidence.windows.previous.end}</time>
            {' )'}
          </span>
        </span>
      ),
    },
    {
      term: 'Evidence cutoff block',
      value: String(evidence.cutoffBlock),
      developerOnly: true,
    },
    {
      term: 'Predecessor',
      value: selection.previousPublicationId === null
        ? <span className="sec-ink">None recorded in the current index</span>
        : (
          <Identifier
            value={selection.previousPublicationId}
            label="Previous Publication"
            kind="proof"
          />
        ),
    },
  ];

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>One immutable Publication</h2>
        <p className="sec-ink prose">
          Every count, window and hash below is read from a single Publication that is written once,
          signed, and never edited.
        </p>
      </div>

      <div className="proof-block">
        <span className="cap">Publication ID</span>
        <div className="idline">
          <Identifier value={selection.publicationId} label="Publication ID" kind="proof" />
          {selection.pinned ? (
            <span className="tag">Pinned by this request</span>
          ) : (
            <span className="tag">
              {'Selected from the signed current index'
                + (selection.currentIndexSignatureVerified ? ' · signature verified' : '')}
              <span className="sr-only">
                {selection.currentIndexSignatureVerified
                  ? '. The read interface verified the current index against the operator’s '
                    + 'external public key. This page did not verify it and does not claim to.'
                  : ''}
              </span>
            </span>
          )}
        </div>
        <p className="normal-only sec-ink" style={{ fontSize: '13.5px' }}>
          The short form is for reading and comparing at a glance. The whole value is in the
          accessible name and the tooltip.
        </p>
        <p className="dev-only sec-ink" style={{ fontSize: '13.5px' }}>
          {'publication_id is the literal prefix pub_ followed by the SHA-256 of the exact '
            + 'canonical manifest.core.json bytes. Truncation is display only; it is never an '
            + 'identifier.'}
        </p>
        {selection.promotedAt === null ? null : (
          <p className="cap dev-only">
            {'current.index.json · promoted_at '}
            <time dateTime={selection.promotedAt}>{selection.promotedAt}</time>
          </p>
        )}
      </div>

      <KeyValueList entries={entries} columns />
    </section>
  );
}
