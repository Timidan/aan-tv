import { notFound } from 'next/navigation';

import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { EditionBody } from '@/components/edition/EditionBody.tsx';
import { EditionHeader } from '@/components/edition/EditionHeader.tsx';
import { EvidenceRefList } from '@/components/edition/EvidenceRefList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCorrectionPage, parseEdition } from '@/lib/api/editorial.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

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

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ readonly slug: string }>;
}) {
  const { slug } = await params;
  return surfaceMetadata({
    title: 'Edition ' + slug,
    path: '/editions/' + encodeURIComponent(slug),
    description: 'An Edition bound to one evidence Publication, approved by a named person and referenced claim by claim.',
  });
}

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
      path={'/editions/' + encodeURIComponent(slug)}
      section="/editions"
      masthead={
        <SurfaceHeader
          context={context}
          route="/editions/[slug]"
          eyebrow="Edition"
          headline={edition.state === 'ok' ? edition.value.data.title : 'Edition'}
          instrumentWidth="full"
          instrumentLabel="The approval and the evidence this account was written against"
          instrument={edition.state === 'ok' ? (
            <div className="edition-plate">
              <p className="edition-plate-summary">{edition.value.data.summary}</p>
              <EditionHeader
                edition={edition.value.data}
                publicationHref={(publicationId) =>
                  href('/', { ...context, pin: publicationId })}
              />
            </div>
          ) : (
            <p className="sec-ink">
              {'This Edition could not be read from the selected Publication, so nothing about '
                + 'it is shown.'}
            </p>
          )}
          panels={[
            {
              key: 'approved-by',
              name: 'Approved by',
              reading: 'declared',
              value: edition.state === 'ok' ? edition.value.data.approval.approvedBy : null,
              scope: 'A named person, against this evidence',
              note: 'An Edition exists only once a named person has approved it. It is a human '
                + 'account, not a derived result.',
            },
            {
              key: 'refs',
              name: 'Evidence references',
              reading: 'declared',
              value: edition.state === 'ok'
                ? formatCount(edition.value.data.evidenceRefs.length)
                : null,
              scope: 'Named by this account',
              note: 'Every reference carries the Publication it points into, so following one '
                + 'keeps a reader inside the evidence this Edition was approved against.',
            },
            {
              key: 'bound',
              name: 'Bound to',
              reading: 'declared',
              value: 'One Publication',
              scope: 'The evidence this account was written from',
              note: 'An Edition is bound to one Publication and can never be read as a statement '
                + 'about current evidence.',
            },
          ]}
          panelsLabel="Readings on this Edition"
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
          <article className="region edition-article" aria-labelledby="aan-edition-body">
            <div className="region-head">
              <h2 id="aan-edition-body">The account</h2>
            </div>
            <div className="edition-column">
              <EditionBody markdown={edition.value.data.bodyMarkdown} />
            </div>
            <p className="cap edition-article-note">
              {'Written by a person and approved as written. It is rendered as plain blocks: no '
                + 'markup from the approved text reaches this page, and no link inside it is '
                + 'followed.'}
            </p>
          </article>

          <section className="region" aria-labelledby="aan-edition-evidence">
            <div className="region-head">
              <h2 id="aan-edition-evidence">Evidence this Edition names</h2>
            </div>
            <EvidenceRefList
              refs={edition.value.data.evidenceRefs}
              heading="References"
              audience={context.audience}
            />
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
          audience={context.audience}
        />
      ) : null}

      <section className="region" aria-labelledby="aan-edition-proof">
        <div className="region-head">
          <h2 id="aan-edition-proof">Check this Edition</h2>
        </div>
        <details className="disclosure">
          <summary>The Publication boundary this account was read under</summary>
          <div className="disclosure-body">
            {edition.state === 'ok' && selection.state === 'ok' ? (
              <PublicationBoundary
                selection={selection.value}
                evidence={edition.value.evidence}
              />
            ) : null}
          </div>
        </details>
        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/editions', context)}>All Editions</a>
          {' · '}
          <a href={href('/corrections', context)}>All corrections</a>
          {' · '}
          <a
            href={edition.state === 'ok'
              ? href('/dispute', context, {
                kind: 'publication',
                target: edition.value.data.evidencePublicationId,
              })
              : href('/dispute', context)}
          >
            Dispute something in this account
          </a>
        </p>
      </section>
    </PageShell>
  );
}
