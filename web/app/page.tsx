import { RoomBand, type RoomEdition, type RoomSample } from '@/components/room/RoomBand.tsx';
import { RoomChannels } from '@/components/room/RoomChannels.tsx';
import { RoomDesk, type RoomCorrection } from '@/components/room/RoomDesk.tsx';
import { RoomFoot } from '@/components/room/RoomFoot.tsx';
import { RoomLatest } from '@/components/room/RoomLatest.tsx';
import { RoomLedger } from '@/components/room/RoomLedger.tsx';
import { RoomMetrics } from '@/components/room/RoomMetrics.tsx';
import { RoomNav } from '@/components/room/RoomNav.tsx';
import { RoomNotices, type RoomNotice } from '@/components/room/RoomNotices.tsx';
import { RoomStage } from '@/components/room/RoomStage.tsx';
import { RoomStates, type RoomStateRow } from '@/components/room/RoomStates.tsx';
import { RoomStrip } from '@/components/room/RoomStrip.tsx';
import { RoomTapeLine } from '@/components/room/RoomTapeLine.tsx';
import { NAV_PATHS } from '@/components/shell/SiteNav.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage, parseEditionPage, CORRECTION_REASON_TEXT } from '@/lib/api/editorial.ts';
import { parseNetworkSnapshot } from '@/lib/api/network.ts';
import { actorHeading, parseTapePage } from '@/lib/api/observation.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { fieldStateCounts, registryField } from '@/lib/home/dashboard.ts';
import { homeMetrics } from '@/lib/home/metrics.ts';
import { roomMarks } from '@/lib/room/marks.ts';

import './roll-call.css';
import { SITE_DESCRIPTION, surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Home: the roll call.
 *
 * This route is a port of the roll-call prototype (since removed from the repository), which was
 * the landing page's specification rather than a reference for one. The page
 * opens as a photograph of a control room, thresholded into two colours, with
 * one mark on the wall for every registered application the selected
 * Publication carries, and a single line across it: someone has to call the
 * room. Everything else is under it.
 *
 * What the port changed, and why every change is in the same direction:
 *
 *   - the prototype's counts, block number, event ticker, channel cards,
 *     Edition plate and correction records were sample data, and none of it
 *     survives. Each of them is read here from the selected Publication at
 *     request time; nothing on this page is written as a value, and a read that
 *     did not complete says so in place of a figure rather than printing a zero;
 *   - the prototype's four named labels for an application are a judgment
 *     AAN-TV does not publish. The fold that carried them carries the three
 *     observed states the register is actually measured in, beside the
 *     registry's own declared total;
 *   - the prototype's rising block counter and pulsing dot imply activity while
 *     a reader watches. The dot is the Live Monitor's own state, which really
 *     is live, and the number beside it is a fixed evidence cutoff;
 *   - the photograph is decoration and is labelled as decoration, in the foot
 *     and in the line along the arena. Nothing is derived from it.
 *
 * The whole of the register is drawn, including every application no
 * Observation names. The current Publication is quiet, and the page draws that:
 * the register stands at its full size and the count of applications named
 * inside the current window is printed at display scale as the zero it is.
 *
 * Identifiers, digests, the complete signal record and the Method are one link
 * away rather than in the opening screen. That is a decision about order, not
 * about disclosure: the surfaces that carry them are unchanged.
 *
 * Order is not the same as omission, so the page ends with a ledger rather than
 * with the correction desk. It states the two clocks apart, the two captured
 * windows every count is bounded by, how registry declarations are distributed
 * across declared owners, and what the capture could not see at all — in small
 * type, under everything, with the one way to the complete signal record at the
 * end of it. Every boundary the arena reads past is stated there once.
 */

export const dynamic = 'force-dynamic';

export const metadata = {
  ...surfaceMetadata({ title: 'AAN-TV', path: '/', description: SITE_DESCRIPTION }),
  title: { absolute: 'AAN-TV' },
};

const TAPE_LINE_LIMIT = 4;
const PHOTO_SRC = '/room/control-room.jpg';

export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const { selection, monitor } = context;

  // Five reads, issued together and all pinned to the one selection resolved
  // above. None of them can change that selection, so ordering them would only
  // have added the interface's round trips together.
  const [network, coverage, tape, corrections, editions] = selection.state === 'ok'
    ? await Promise.all([
      readEvidence('getNetwork', selection.value, parseNetworkSnapshot),
      readEvidence('getCoverage', selection.value, parseCoverage),
      readEvidence('getTape', selection.value, parseTapePage, {
        query: { limit: String(TAPE_LINE_LIMIT) },
      }),
      readEvidence('listCorrections', selection.value, parseCorrectionPage),
      readEvidence('listEditions', selection.value, parseEditionPage, {
        query: { limit: '1' },
      }),
    ])
    : ([selection, selection, selection, selection, selection] as const);

  const snapshot = network.state === 'ok' ? network.value.data : null;
  const cells = snapshot === null ? [] : registryField(snapshot.agents);
  const counts = fieldStateCounts(cells);
  const marks = roomMarks(cells);
  const metrics = coverage.state === 'ok' ? homeMetrics(coverage.value.data.signals) : null;

  const registered = snapshot === null ? null : snapshot.registeredApplicationCount;
  const named = snapshot === null ? null : counts.current;
  const currentWindow = snapshot === null ? null : snapshot.windows.current;
  const previousWindow = snapshot === null ? null : snapshot.windows.previous;
  const windowDays = currentWindow === null
    ? null
    : Math.round(currentWindow.durationMs / 86_400_000);

  const stateRows: readonly RoomStateRow[] = [
    {
      key: 'current',
      name: 'Named this window',
      count: snapshot === null ? null : formatCount(counts.current),
      rule: 'Observation in the current window',
    },
    {
      key: 'previous_only',
      name: 'Named last window',
      count: snapshot === null ? null : formatCount(counts.previous_only),
      rule: 'Observation in the previous window only',
    },
    {
      key: 'none',
      name: 'Named in neither',
      count: snapshot === null ? null : formatCount(counts.none),
      rule: 'No Observation in either window',
    },
    {
      key: 'declared',
      name: 'On the register',
      count: registered === null ? null : formatCount(registered),
      rule: 'Registry presence is a declaration, not behaviour',
    },
  ];

  const currentTapeEntries = tape.state === 'ok'
    ? tape.value.data.items.filter((entry) => entry.observation.windowKind === 'current')
    : [];
  const tapeLines = currentTapeEntries.map((entry) =>
      entry.observation.event.observedAt + ' · ' + actorHeading(entry.observation.caller)
      + ' queued a message to ' + actorHeading(entry.observation.callee)
      + ' · block ' + formatCount(entry.observation.event.blockNumber)
      + ' · ' + shortenIdentifier(entry.traceId).display);
  // A Tape that read cleanly and held nothing is a measured zero, and it is
  // labelled as one rather than left to look like a read that did not complete.
  const quietLine = tape.state === 'ok'
    ? 'Quiet · 0 · No Observation inside the current window'
    : 'Tape not read';

  const carried = corrections.state === 'ok' ? corrections.value.data.items : [];
  // One page of corrections is not the count of corrections. A cursor means the
  // interface holds at least one more page, so what this page can state is a
  // floor and it is drawn as one rather than as a total nobody read.
  const correctionTally = corrections.state === 'ok'
    ? formatCount(carried.length) + (corrections.value.data.nextCursor === null ? '' : '+')
    : null;
  const firstCorrection = carried[0];
  const correction: RoomCorrection | null = firstCorrection === undefined ? null : {
    correctionId: firstCorrection.correctionId,
    summary: firstCorrection.summary,
    reason: CORRECTION_REASON_TEXT[firstCorrection.reason],
    targetPublicationId: firstCorrection.targetPublicationId,
    approvedAt: firstCorrection.approval.approvedAt,
  };

  const firstEdition = editions.state === 'ok' ? editions.value.data.items[0] : undefined;
  const edition: RoomEdition | null = firstEdition === undefined ? null : {
    slug: firstEdition.slug,
    title: firstEdition.title,
    summary: firstEdition.summary,
    approvedBy: firstEdition.approval.approvedBy,
    approvedAt: firstEdition.approval.approvedAt,
    evidencePublicationId: firstEdition.evidencePublicationId,
    evidenceRefCount: firstEdition.evidenceRefs.length,
  };

  const sampleAgent = snapshot === null ? undefined : snapshot.agents[0];
  const sample: RoomSample | null = sampleAgent === undefined || selection.state !== 'ok'
    ? null
    : {
      programId: sampleAgent.programId,
      declaredHandle: sampleAgent.declaredHandle,
      observations: sampleAgent.current.incidentObservations,
      counterparts: sampleAgent.current.distinctRegisteredApplicationCounterparts,
      publicationId: selection.value.publicationId,
    };

  // Every read this page issued that produced nothing, named under the arena.
  // A figure that could not be read says so where it would have stood; this is
  // where a reader finds out which read it was.
  const notices: readonly RoomNotice[] = [
    selection.state === 'ok' ? null : {
      key: 'selection',
      result: selection,
      heading: 'No Publication selected',
      what: 'Nothing read.',
    },
    network.state === 'ok' ? null : {
      key: 'network',
      result: network,
      heading: 'Network snapshot not read',
      what: 'No marks, no register.',
    },
    coverage.state === 'ok' ? null : {
      key: 'coverage',
      result: coverage,
      heading: 'Signals not read',
      what: 'No signals, no limits.',
    },
    tape.state === 'ok' ? null : {
      key: 'tape',
      result: tape,
      heading: 'Recent observations not read',
      what: 'No tape line.',
    },
    corrections.state === 'ok' ? null : {
      key: 'corrections',
      result: corrections,
      heading: 'Corrections not read',
      what: 'No correction count.',
    },
    editions.state === 'ok' ? null : {
      key: 'editions',
      result: editions,
      heading: 'Editions not read',
      what: 'No Edition.',
    },
  ].filter((notice): notice is RoomNotice => notice !== null);

  const navEntries = NAV_PATHS.map((entry) => ({
    href: href(entry.path, context),
    label: entry.label,
    current: entry.path === '/',
    section: false,
  }));

  return (
    <div className="roll-call" data-audience={context.audience}>
      <RoomNav
        monitor={monitor.state === 'ok' ? monitor.value.state : null}
        cutoffBlock={snapshot === null ? null : formatCount(snapshot.evidenceCutoffBlock)}
        homeHref={href('/', context)}
      />

      <main id="main">
        <RoomStage
          marks={marks}
          photoSrc={PHOTO_SRC}
          label={'The captured register, one mark per registered application, over a '
            + 'photograph of a control room. The photograph is decoration; the marks are read.'}
        >
          <div className="rc-copy">
            {/*
              * The headline and the sentence that says what this is share one
              * layer, so a reader who never scrolls still learns the subject.
              * The scrub stacks the layers of .rc-copy into a single screen
              * cell, so the two have to arrive as one element rather than as
              * siblings that would print over each other.
              */}
            <div className="rc-lead rc-t" data-layer="headline">
              <h1 className="rc-h1">
                Someone has to call <em>the room.</em>
              </h1>
              <p className="rc-stand">
                {'An independent public record of what is observably happening among Vara’s '
                  + 'registered agents. Not an official Vara product.'}
              </p>
            </div>
            <p className="rc-dek rc-t" data-layer="deck">
              {registered === null ? 'The register could not be read. ' : null}
              <b>
                {'Every reading here can be recomputed from one signed Publication by a stranger.'}
              </b>
            </p>
          </div>

          <div className="rc-register rc-t" data-layer="register">
            <span className="rc-register-n" data-read={registered === null ? 'no' : 'yes'}>
              {registered === null ? 'not read' : formatCount(registered)}
            </span>
            registered
            <small>
              {'one mark each'}
              {currentWindow === null ? null : (
                <>
                  <br />
                  <time dateTime={currentWindow.start}>{currentWindow.start}</time>
                  <span className="rc-register-to">{' → '}</span>
                  <time dateTime={currentWindow.end}>{currentWindow.end}</time>
                </>
              )}
            </small>
          </div>

          <div className="rc-named rc-t" data-layer="named">
            {named === null ? '/ not read' : '/ ' + formatCount(named) + ' named'}
            <small>
              {named === null ? 'not read' : 'by an Observation this window'}
              {named === null ? null : <b>{' · hover a mark'}</b>}
            </small>
          </div>

          <div className="rc-cue rc-t" data-layer="cue">
            scroll
            <i aria-hidden="true" />
          </div>

          <div className="rc-tag rc-t" data-layer="tape">
            <RoomTapeLine lines={tapeLines.length > 0 ? tapeLines : [quietLine]} />
            <span className="rc-credit">
              photo: NASA Goddard, CC BY 2.0 · decorative
            </span>
          </div>
        </RoomStage>

        <RoomNotices notices={notices} />

        <RoomStrip
          registeredCount={registered === null ? null : formatCount(registered)}
        />

        <RoomMetrics
          metrics={metrics}
          windowDays={windowDays}
          seriesHref={(seriesId) => href('/coverage', context, {}, 'series-' + seriesId)}
        />

        <RoomStates
          rows={stateRows}
          methodHref={href('/method', context)}
          disputeHref={href('/dispute', context)}
        />

        <RoomLatest
          entries={currentTapeEntries}
          read={tape.state === 'ok'}
          monitorState={monitor.state === 'ok' ? monitor.value.state : null}
          historical={snapshot === null ? null : snapshot.historicalLatestInteraction}
          windowStart={currentWindow === null ? undefined : currentWindow.start}
          windowEnd={currentWindow === null ? undefined : currentWindow.end}
          tapeHref={href('/tape', context)}
          traceHref={(traceId) => href('/interactions/' + encodeURIComponent(traceId), context)}
        />

        <RoomChannels
          agents={snapshot === null ? null : snapshot.agents}
          registeredCount={registered}
          namedCount={named}
          windowStart={currentWindow === null ? null : currentWindow.start}
          windowEnd={currentWindow === null ? null : currentWindow.end}
          networkHref={href('/network', context)}
          agentHref={(programId) => href('/agents/' + encodeURIComponent(programId), context)}
        />

        <RoomBand
          edition={edition}
          editionRead={editions.state === 'ok'}
          editionHref={edition === null
            ? null
            : href('/editions/' + encodeURIComponent(edition.slug), context)}
          editionsHref={href('/editions', context)}
          correctionCount={correctionTally}
          sample={sample}
          developersHref={href('/developers', context)}
        />

        <RoomDesk
          correction={correction}
          correctionCount={correctionTally}
          correctionsHref={href('/corrections', context)}
          targetHref={correction === null
            ? null
            : href('/', { ...context, pin: correction.targetPublicationId })}
        />

        <RoomLedger
          signals={coverage.state === 'ok' ? coverage.value.data.signals : null}
          capabilities={coverage.state === 'ok' ? coverage.value.data.capabilities : null}
          evidence={network.state === 'ok' ? network.value.evidence : null}
          monitor={monitor.state === 'ok' ? monitor.value : null}
          monitorMaxAgeMs={context.monitorMaxAgeMs}
          now={context.now}
          windowDays={windowDays}
          windowStart={currentWindow === null ? null : currentWindow.start}
          windowEnd={currentWindow === null ? null : currentWindow.end}
          previousStart={previousWindow === null ? null : previousWindow.start}
          previousEnd={previousWindow === null ? null : previousWindow.end}
          coverageHref={href('/coverage', context)}
        />
      </main>

      <RoomFoot entries={navEntries} />
    </div>
  );
}
