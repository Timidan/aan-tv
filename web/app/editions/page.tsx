import { EDITION_BOUNDARY_BRIEF } from '@/components/edition/EditionHeader.tsx';
import { EditionIndex, EditionLead } from '@/components/edition/EditionIndex.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseEditionPage } from '@/lib/api/editorial.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { ROUTES } from '@/lib/api/contracts/routes.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Editions.
 *
 * Human accounts, each bound to one evidence Publication and approved by a
 * named person. The list states that boundary once, and every entry repeats
 * which Publication it was approved against, so an Edition can never be read as
 * a statement about current evidence.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Editions',
  path: '/editions',
  description:
    'Human interpretation bound to one evidence Publication, approved by a named person and referenced claim by claim.',
});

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
        <SurfaceHeader
          context={context}
          route="/editions"
          eyebrow="Editions"
          headline={<>What a person<br />concluded, and<br />from what</>}
          deck={EDITION_BOUNDARY_BRIEF}
          instrumentLabel="The Edition this Publication lists first"
          instrument={
            <EditionLead
              edition={editions.state === 'ok' ? editions.value.data.items[0] ?? null : null}
              editionHref={(slug) => href('/editions/' + encodeURIComponent(slug), context)}
            />
          }
          panels={[
            {
              key: 'approved',
              name: 'Approved Editions',
              reading: 'declared',
              value: editions.state === 'ok'
                ? formatCount(editions.value.data.items.length)
                : null,
              scope: 'On this page of this Publication',
              note: editions.state === 'ok'
                ? 'each approved by a named person against this evidence'
                : 'not read',
            },
            {
              key: 'more',
              name: 'More of this Publication',
              reading: 'operational',
              value: editions.state === 'ok'
                ? (editions.value.data.nextCursor === null ? 'Last page' : 'More pages')
                : null,
              scope: 'The interface cursor',
              note: 'cursor pinned to this Publication',
            },
          ]}
          panelsLabel="Readings on this page of Editions"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/editions"
              pin={context.pin}
              keep={{ cursor }}
            />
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
            <EditionIndex
              headingId="aan-editions-list"
              editions={editions.value.data.items}
              editionHref={(slug) => href('/editions/' + encodeURIComponent(slug), context)}
            />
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
              <h2 id="aan-editions-feed">Read this elsewhere</h2>
            </div>
            <details className="disclosure">
              <summary>The Edition feed, and the boundary it carries</summary>
              <div className="disclosure-body">
                <p className="sec-ink prose">
                  The feed carries the same approved Editions; each item names its Publication.
                </p>
                <pre className="cmd">{ROUTES.getEditionFeed.path}</pre>
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={editions}
            heading="Editions not read"
            what="No Edition is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
