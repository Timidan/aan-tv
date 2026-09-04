import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { TapeList } from '@/components/tape/TapeList.tsx';
import { TapeTimeline } from '@/components/tape/TapeTimeline.tsx';
import { ROUTES } from '@/lib/api/contracts/routes.ts';
import { parseTapePage } from '@/lib/api/observation.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { buildTimeline } from '@/lib/tape/timeline.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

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

export const metadata = surfaceMetadata({
  title: 'Tape',
  path: '/tape',
  description:
    'Queued-message observations in Publication order: one row per record the captured source exposed.',
});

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

  // The rail restates, as figures, exactly what the timeline draws as a shape,
  // so the picture and the numbers on this screen cannot disagree. All of it is
  // about this page of the Tape and says so; none of it is a total.
  const timeline = tape.state === 'ok'
    ? buildTimeline(
      tape.value.data.items,
      tape.value.evidence.windows.current.start,
      tape.value.evidence.windows.current.end,
    )
    : null;

  const panels = [
    {
      key: 'on-page',
      name: 'Observations on this page',
      reading: 'observed' as const,
      value: tape.state === 'ok' ? formatCount(tape.value.data.items.length) : null,
      scope: 'One page of the Tape',
      note: tape.state === 'ok' ? 'in Publication order' : 'Tape not read',
    },
    {
      key: 'in-window',
      name: 'Inside the current window',
      reading: 'observed' as const,
      value: timeline === null ? null : formatCount(timeline.counted),
      scope: 'Of the records on this page',
      note: timeline === null
        ? 'window not read'
        : formatCount(timeline.outsideWindow) + ' on this page outside the window',
    },
    {
      key: 'more',
      name: 'More of this Publication',
      reading: 'operational' as const,
      value: tape.state === 'ok'
        ? (tape.value.data.nextCursor === null ? 'Last page' : 'More pages')
        : null,
      scope: 'The interface cursor',
      note: 'cursor pinned to this Publication',
    },
  ];

  return (
    <PageShell
      context={context}
      path="/tape"
      masthead={
        <SurfaceHeader
          context={context}
          route="/tape"
          eyebrow="Tape"
          headline={<>Every observation,<br />in order</>}
          deck="One row is one queued-message record the captured source exposed."
          instrumentLabel="This page of observations, laid out across the current window"
          instrument={tape.state === 'ok' ? (
            <TapeTimeline
              entries={tape.value.data.items}
              windowStart={tape.value.evidence.windows.current.start}
              windowEnd={tape.value.evidence.windows.current.end}
            />
          ) : (
            <p className="sec-ink">Tape not read. Nothing is drawn in its place.</p>
          )}
          panels={panels}
          panelsLabel="Readings on this page of the Tape"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/tape"
              pin={context.pin}
              keep={{ cursor }}
            />
          }
        />
      }
    >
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

          <section className="region" aria-labelledby="aan-tape-proof">
            <div className="region-head">
              <h2 id="aan-tape-proof">Check this page</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this page was read under, and the feed</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={tape.value.evidence}
                  />
                ) : null}
                <p className="sec-ink prose">
                  The feed carries the same Observations and names the same Publication.
                </p>
                <pre className="cmd">{ROUTES.getTapeFeed.path}</pre>
              </div>
            </details>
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
            what="No observation is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
