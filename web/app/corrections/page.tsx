import { CorrectionInstrument } from '@/components/correction/CorrectionInstrument.tsx';
import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { FlowDiagram } from '@/components/instrument/FlowDiagram.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Corrections.
 *
 * The whole correction record for this Publication, and the rule that makes it
 * possible: a correction never edits published bytes. The corrected Publication
 * still verifies against the same hash it always did, and the correction is a
 * separate immutable record that names it.
 *
 * That is why an old Publication stays readable after being corrected, and why
 * correction history cannot be rewritten by publishing again.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Corrections',
  path: '/corrections',
  description:
    'Every correction this Publication carries, and how something gets corrected. A correction adds a record; it never edits one.',
});

const PAGE_SIZE = 25;

export default async function CorrectionsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const cursor = param(params, 'cursor');

  const corrections = context.selection.state === 'ok'
    ? await readEvidence('listCorrections', context.selection.value, parseCorrectionPage, {
      query: { limit: String(PAGE_SIZE), ...(cursor === undefined ? {} : { cursor }) },
    })
    : context.selection;

  return (
    <PageShell
      context={context}
      path="/corrections"
      masthead={
        <SurfaceHeader
          context={context}
          route="/corrections"
          eyebrow="Corrections"
          headline={<>What was wrong,<br />and what replaced it</>}
          deck="A correction adds a record. It never edits one."
          instrumentLabel="Every correction this Publication carries"
          instrument={
            <CorrectionInstrument
              corrections={corrections.state === 'ok' ? corrections.value.data.items : null}
            />
          }
          panels={[
            {
              key: 'carried',
              name: 'Corrections carried',
              reading: 'declared',
              value: corrections.state === 'ok'
                ? formatCount(corrections.value.data.items.length)
                : null,
              scope: 'On this page of this Publication',
              note: corrections.state === 'ok'
                ? 'each an immutable record naming the Publication it corrects'
                : 'not read; no claim that there are none',
            },
            {
              key: 'bytes',
              name: 'Corrected bytes',
              reading: 'declared',
              value: 'Unchanged',
              scope: 'The Publication a correction names',
              note: 'same bytes, same hash, still readable',
            },
            {
              key: 'more',
              name: 'More of this Publication',
              reading: 'operational',
              value: corrections.state === 'ok'
                ? (corrections.value.data.nextCursor === null ? 'Last page' : 'More pages')
                : null,
              scope: 'The interface cursor',
              note: 'cursor pinned to this Publication',
            },
          ]}
          panelsLabel="Readings on the correction record"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/corrections"
              pin={context.pin}
              keep={{ cursor }}
            />
          }
        />
      }
    >
      {corrections.state === 'ok' ? (
        <>
          <CorrectionList
            corrections={corrections.value.data.items}
            heading="Corrections in this Publication"
            emptySentence="This Publication carries no correction. That is the record, not an absence of checking."
            publicationHref={(publicationId) => href('/', { ...context, pin: publicationId })}
            audience={context.audience}
          />

          <nav className="region" aria-label="Correction pages">
            <p className="cap">
              {cursor === undefined ? null : (
                <>
                  <a href={href('/corrections', context)}>Back to the first page</a>
                  {' · '}
                </>
              )}
              {corrections.value.data.nextCursor === null
                ? 'This is the last page of this Publication.'
                : (
                  <a
                    href={href('/corrections', context, {
                      cursor: corrections.value.data.nextCursor,
                    })}
                  >
                    Next page
                  </a>
                )}
            </p>
          </nav>

          <section className="region" aria-labelledby="aan-correction-route">
            <div className="region-head">
              <h2 id="aan-correction-route">How something gets corrected</h2>
            </div>
            <FlowDiagram
              stages={[
                {
                  key: 'raise',
                  label: 'Raise it',
                  caption: 'Name the exact record. Nothing about the submission is published.',
                  lane: 'private',
                },
                {
                  key: 'triage',
                  label: 'Triage',
                  caption: 'A case identifier, carrying no submitted text and no contact detail.',
                  lane: 'private',
                },
                {
                  key: 'correct',
                  label: 'Correct',
                  caption: 'A published correction, and a superseding Publication.',
                  lane: 'evidence',
                },
              ]}
              caption="The path from a dispute to a published correction"
            />
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/dispute', context)}>Raise a dispute</a>
            </p>
          </section>

          <section className="region" aria-labelledby="aan-corrections-proof">
            <div className="region-head">
              <h2 id="aan-corrections-proof">Check this record</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this record was read under</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={corrections.value.evidence}
                  />
                ) : null}
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={corrections}
            heading="Corrections not read"
            what="Corrections not read. No claim that there are none."
          />
        </div>
      )}
    </PageShell>
  );
}
