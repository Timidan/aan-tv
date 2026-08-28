import { Identifier } from '@/components/evidence/Identifier.tsx';
import { EDITION_BOUNDARY } from '@/components/edition/EditionHeader.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseEditionPage } from '@/lib/api/editorial.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { ROUTES } from '@/lib/api/contracts/routes.ts';

/**
 * Editions.
 *
 * Human accounts, each bound to one evidence Publication and approved by a
 * named person. The list states that boundary once, and every entry repeats
 * which Publication it was approved against, so an Edition can never be read as
 * a statement about current evidence.
 */

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

export default async function EditionsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const cursor = param(params, 'cursor');

  const editions = context.selection.state === 'ok'
    ? await readEvidence('listEditions', context.selection.value, parseEditionPage, {
      query: { limit: String(PAGE_SIZE), ...(cursor === undefined ? {} : { cursor }) },
    })
    : context.selection;

  return (
    <PageShell
      context={context}
      path="/editions"
      masthead={
        <Masthead
          eyebrow="Editions"
          headline={<>What a person<br />concluded, and<br />from what</>}
          deck={<>{EDITION_BOUNDARY}</>}
          controls={
            <AudienceSwitch audience={context.audience} basePath="/editions" pin={context.pin} />
          }
        />
      }
    >
      {editions.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-editions-list">
            <div className="region-head">
              <h2 id="aan-editions-list">Approved Editions in this Publication</h2>
            </div>

            {editions.value.data.items.length === 0 ? (
              <p className="sec-ink prose">
                {'This Publication carries no approved Edition. That is a complete answer: an '
                  + 'Edition exists only once a named person has approved it against this '
                  + 'evidence.'}
              </p>
            ) : (
              <ul className="claims">
                {editions.value.data.items.map((edition) => (
                  <li className="claim" key={edition.editionId}>
                    <div className="claim-head">
                      <span className="tag">Approved</span>
                      <span className="cap">
                        <time dateTime={edition.approval.approvedAt}>
                          {edition.approval.approvedAt}
                        </time>
                      </span>
                      <span className="cap">{edition.approval.approvedBy}</span>
                    </div>
                    <h3 style={{ fontSize: '19px', marginBottom: '6px' }}>
                      <a href={href('/editions/' + encodeURIComponent(edition.slug), context)}>
                        {edition.title}
                      </a>
                    </h3>
                    <p>{edition.summary}</p>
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
            )}
          </section>

          <nav className="region" aria-label="Edition pages">
            <p className="cap">
              {cursor === undefined ? null : (
                <>
                  <a href={href('/editions', context)}>Back to the first page</a>
                  {' · '}
                </>
              )}
              {editions.value.data.nextCursor === null
                ? 'This is the last page of this Publication.'
                : (
                  <a href={href('/editions', context, { cursor: editions.value.data.nextCursor })}>
                    Next page
                  </a>
                )}
            </p>
          </nav>

          <section className="region" aria-labelledby="aan-editions-feed">
            <div className="region-head">
              <h2 id="aan-editions-feed">Feed</h2>
              <p className="sec-ink prose">
                {'The feed carries the same approved Editions and the same Publication boundary '
                  + 'as this page. A feed reader sees the boundary too: each item names the '
                  + 'Publication it was approved against.'}
              </p>
            </div>
            <pre className="cmd">{ROUTES.getEditionFeed.path}</pre>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={editions}
            heading="Editions not read"
            what="No Edition is listed, because the Edition record could not be read from this Publication."
          />
        </div>
      )}
    </PageShell>
  );
}
