import { notFound } from 'next/navigation';

import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { EditionBody } from '@/components/edition/EditionBody.tsx';
import { EditionHeader } from '@/components/edition/EditionHeader.tsx';
import { EvidenceRefList } from '@/components/edition/EvidenceRefList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCorrectionPage, parseEdition } from '@/lib/api/editorial.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';

/**
 * One Edition.
 *
 * The Publication boundary and the approval come before the account, so a
 * reader knows what the author was looking at and who signed off before they
 * read a word of it. The evidence references come after, each carrying the
 * Publication it points into.
 *
 * Corrections that name this Edition's evidence Publication are listed at the
 * end. An Edition is never edited to absorb a correction: the correction is its
 * own immutable record, and both stay readable.
 */

export const dynamic = 'force-dynamic';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default async function EditionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly slug: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { slug } = await params;
  if (!SLUG.test(slug)) notFound();

  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

  const edition = selection.state === 'ok'
    ? await readEvidence('getEdition', selection.value, parseEdition, { pathParams: { slug } })
    : selection;
  const corrections = selection.state === 'ok'
    ? await readEvidence('listCorrections', selection.value, parseCorrectionPage)
    : selection;

  if (edition.state === 'unavailable' && edition.reason === 'not_found') notFound();

  const related = edition.state === 'ok' && corrections.state === 'ok'
    ? corrections.value.data.items.filter((correction) =>
      correction.targetPublicationId === edition.value.data.evidencePublicationId)
    : [];

  return (
    <PageShell
      context={context}
      path="/editions"
      masthead={
        <Masthead
          eyebrow="Edition"
          headline={<>{edition.state === 'ok' ? edition.value.data.title : 'Edition'}</>}
          deck={
            <>
              {edition.state === 'ok'
                ? edition.value.data.summary
                : 'This Edition could not be read from the selected Publication.'}
            </>
          }
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath={'/editions/' + encodeURIComponent(slug)}
              pin={context.pin}
            />
          }
        />
      }
    >
      {edition.state === 'ok' ? (
        <>
          <EditionHeader
            edition={edition.value.data}
            publicationHref={(publicationId) => href('/', { ...context, pin: publicationId })}
          />

          {selection.state === 'ok' ? (
            <PublicationBoundary
              selection={selection.value}
              evidence={edition.value.evidence}
            />
          ) : null}

          <section className="region" aria-labelledby="aan-edition-body">
            <div className="region-head">
              <h2 id="aan-edition-body">The account</h2>
              <p className="sec-ink prose">
                {'Written by a person and approved as written. It is rendered as plain blocks: '
                  + 'no markup from the approved text reaches this page, and no link inside it '
                  + 'is followed.'}
              </p>
            </div>
            <div className="prose">
              <EditionBody markdown={edition.value.data.bodyMarkdown} />
            </div>
          </section>

          <section className="region" aria-labelledby="aan-edition-evidence">
            <div className="region-head">
              <h2 id="aan-edition-evidence">Evidence this Edition names</h2>
              <p className="sec-ink prose">
                {'Every reference carries the Publication it points into, so following one keeps '
                  + 'a reader inside the evidence this Edition was approved against.'}
              </p>
            </div>
            <EvidenceRefList refs={edition.value.data.evidenceRefs} heading="References" />
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={edition}
            heading="Edition not read"
            what="Nothing from this Edition is shown, because it could not be read from the selected Publication."
          />
        </div>
      )}

      {corrections.state === 'ok' ? (
        <CorrectionList
          corrections={related}
          heading="Corrections to this Edition's evidence"
          emptySentence="No correction names the Publication this Edition was approved against."
          publicationHref={(publicationId) => href('/', { ...context, pin: publicationId })}
        />
      ) : null}

      <section className="region" aria-label="Related surfaces">
        <p className="cap">
          <a href={href('/editions', context)}>All Editions</a>
          {' · '}
          <a href={href('/corrections', context)}>All corrections</a>
          {' · '}
          <a href={href('/dispute', context)}>Dispute something in this account</a>
        </p>
      </section>
    </PageShell>
  );
}
