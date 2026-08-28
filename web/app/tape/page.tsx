import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { TapeList } from '@/components/tape/TapeList.tsx';
import { ROUTES } from '@/lib/api/contracts/routes.ts';
import { parseTapePage } from '@/lib/api/observation.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';

/**
 * The Tape.
 *
 * Queued-message Observations in the order the Publication lists them. Each row
 * carries the exact record the source exposed and a way into the Trace it
 * belongs to and into its raw captured bytes.
 *
 * Pagination follows the interface's own cursor. Cursors are opaque and pinned
 * to the same Publication as the page, so paging forward can never cross an
 * evidence boundary.
 */

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;

export default async function TapePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const cursor = param(params, 'cursor');

  const tape = context.selection.state === 'ok'
    ? await readEvidence('getTape', context.selection.value, parseTapePage, {
      query: { limit: String(PAGE_SIZE), ...(cursor === undefined ? {} : { cursor }) },
    })
    : context.selection;

  return (
    <PageShell
      context={context}
      path="/tape"
      masthead={
        <Masthead
          eyebrow="Tape"
          headline={<>Every observation,<br />in order</>}
          deck={
            <>
              One row is one queued-message record the captured source exposed. The wording is the
              record, not a summary of it, and every row links to the exact captured bytes it came
              from.
            </>
          }
          strips={[
            {
              label: 'Source state and publication boundary',
              content: (
                <>
                  {context.monitor.state === 'ok'
                    ? (
                      <MonitorStateBadge
                        state={context.monitor.value.state}
                        reasonCodes={context.monitor.value.reasonCodes}
                      />
                    )
                    : <span className="tag tag-unknown">Monitor state not read</span>}
                  {context.selection.state === 'ok' ? (
                    <span className="mono sec-ink">
                      <span className="cap">Publication</span>
                      <Identifier
                        value={context.selection.value.publicationId}
                        label="Publication ID"
                        kind="proof"
                      />
                    </span>
                  ) : null}
                </>
              ),
            },
          ]}
          controls={
            <AudienceSwitch audience={context.audience} basePath="/tape" pin={context.pin} />
          }
        />
      }
    >
      {tape.state === 'ok' && context.selection.state === 'ok' ? (
        <PublicationBoundary
          selection={context.selection.value}
          evidence={tape.value.evidence}
        />
      ) : null}

      {tape.state === 'ok' ? (
        <>
          <TapeList
            heading="Observations in this Publication"
            entries={tape.value.data.items}
            windowStart={tape.value.evidence.windows.current.start}
            windowEnd={tape.value.evidence.windows.current.end}
            traceHref={(traceId) => href('/interactions/' + encodeURIComponent(traceId), context)}
            agentHref={(programId) => href('/agents/' + encodeURIComponent(programId), context)}
          />

          <section className="region" aria-labelledby="aan-tape-feed">
            <div className="region-head">
              <h2 id="aan-tape-feed">Feed</h2>
              <p className="sec-ink prose">
                {'The feed carries the same Observations and the same Publication boundary as '
                  + 'this page. Each item names the Publication it was read from, so a feed '
                  + 'reader sees the boundary too and cannot merge two of them.'}
              </p>
            </div>
            <pre className="cmd">{ROUTES.getTapeFeed.path}</pre>
          </section>

          <nav className="region" aria-label="Tape pages">
            <p className="cap">
              {cursor === undefined ? null : (
                <>
                  <a href={href('/tape', context)}>Back to the first page</a>
                  {' · '}
                </>
              )}
              {tape.value.data.nextCursor === null
                ? 'This is the last page of this Publication.'
                : (
                  <a
                    href={href('/tape', context, { cursor: tape.value.data.nextCursor })}
                  >
                    Next page
                  </a>
                )}
            </p>
          </nav>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={tape}
            heading="Tape not read"
            what="No observation is listed, because the Tape could not be read from this Publication."
          />
        </div>
      )}
    </PageShell>
  );
}
