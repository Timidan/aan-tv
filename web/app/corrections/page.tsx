import { CorrectionList } from '@/components/correction/CorrectionList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';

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
        <Masthead
          eyebrow="Corrections"
          headline={<>What was wrong,<br />and what replaced it</>}
          deck={
            <>
              A correction adds a record. It never edits one. The Publication a correction names
              keeps its exact bytes and its exact hash, and both remain readable after the
              correction is published.
            </>
          }
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/corrections"
              pin={context.pin}
            />
          }
        />
      }
    >
      {corrections.state === 'ok' && context.selection.state === 'ok' ? (
        <PublicationBoundary
          selection={context.selection.value}
          evidence={corrections.value.evidence}
        />
      ) : null}

      {corrections.state === 'ok' ? (
        <>
          <CorrectionList
            corrections={corrections.value.data.items}
            heading="Corrections in this Publication"
            emptySentence="This Publication carries no correction. That is the record, not an absence of checking."
            publicationHref={(publicationId) => href('/', { ...context, pin: publicationId })}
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
            <ol className="limits">
              <li>
                <span className="cap">1 · Raise it</span>
                <span>
                  {'Anyone can submit a bounded dispute naming the exact record they think is '
                    + 'wrong. Nothing about the submission is published.'}
                </span>
              </li>
              <li>
                <span className="cap">2 · Triage</span>
                <span>
                  {'An operator reads it. A submission that becomes a case gets a public case '
                    + 'identifier, which carries no submitted text and no contact detail.'}
                </span>
              </li>
              <li>
                <span className="cap">3 · Correct</span>
                <span>
                  {'If the evidence supports it, a correction is approved and published, and a '
                    + 'superseding Publication is produced. The original stays exactly as it was '
                    + 'signed.'}
                </span>
              </li>
            </ol>
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/dispute', context)}>Raise a dispute</a>
            </p>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={corrections}
            heading="Corrections not read"
            what="The correction record could not be read, so this page does not claim there are none."
          />
        </div>
      )}
    </PageShell>
  );
}
