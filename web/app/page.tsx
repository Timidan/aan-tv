import { Identifier } from '@/components/evidence/Identifier.tsx';
import { IntegrityStatement } from '@/components/evidence/IntegrityStatement.tsx';
import { MeasureGrid, MeasureTile } from '@/components/evidence/Measure.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { CorrectionNotice } from '@/components/correction/CorrectionNotice.tsx';
import { CapabilityLimitations } from '@/components/home/CapabilityLimitations.tsx';
import { Concentration } from '@/components/home/Concentration.tsx';
import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { QuietState } from '@/components/states/QuietState.tsx';
import { ClockPair } from '@/components/status/ClockPair.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { TapeList } from '@/components/tape/TapeList.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseCorrectionPage } from '@/lib/api/editorial.ts';
import { parseNetworkSnapshot } from '@/lib/api/network.ts';
import { parseTapePage } from '@/lib/api/observation.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { HOME_OVERVIEW_SELECTION } from '@/lib/home/overview.ts';

/**
 * Home.
 *
 * One screen answers six questions, in this order and never merged:
 *
 *   1. what state is the live monitor in, and when did it last check;
 *   2. what evidence is published, and through when;
 *   3. what was observed in the trailing 14-day window;
 *   4. how that window compares with the one before it;
 *   5. how registry declarations are distributed;
 *   6. what this Publication cannot show.
 *
 * Every number is read at request time from one Publication. Nothing on this
 * page is written into the source, and a value that could not be read is
 * withheld rather than replaced with a zero.
 *
 * This is an overview, and it says so. The signals it shows are the fixed V1
 * selection in `lib/home/overview.ts`, named by family, metric, window and lens
 * before any value is read. A Publication carrying more signals does not put
 * more tiles here; the complete immutable record of all of them, in every lens,
 * is `/coverage`. The way there is stated once, in the overview introduction,
 * rather than implied — and rather than repeated beside every family panel,
 * which said the same thing four times without adding a fact.
 *
 * The selection does not depend on the reader. Both audiences are shown the
 * same signals with the same values; the developer projection adds provenance
 * beside them and nothing else.
 */

export const dynamic = 'force-dynamic';

const RECENT_OBSERVATION_LIMIT = 8;

export default async function HomePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const { selection, monitor } = context;

  // The four evidence reads are issued together. The order that matters has
  // already happened: `resolvePageContext` selected exactly one Publication and
  // read the separate Live Monitor clock before any of this, so each read below
  // is pinned to the same selection and none of them can change it. They do not
  // depend on each other, and reading them one after another only added the
  // interface's round trips together.
  const [network, coverage, tape, corrections] = selection.state === 'ok'
    ? await Promise.all([
      readEvidence('getNetwork', selection.value, parseNetworkSnapshot),
      readEvidence('getCoverage', selection.value, parseCoverage),
      readEvidence('getTape', selection.value, parseTapePage, {
        query: { limit: String(RECENT_OBSERVATION_LIMIT) },
      }),
      readEvidence('listCorrections', selection.value, parseCorrectionPage),
    ])
    : ([selection, selection, selection, selection] as const);

  const signals = coverage.state === 'ok' ? coverage.value.data.signals : [];
  // Every correction this read returns is one the selected Publication carries,
  // because the read is pinned to that Publication. Each of them targets its
  // predecessor: a Publication never carries a correction against itself, so
  // comparing the target to the selection would filter the notice away every
  // time. They are shown before the evidence, so a reader knows before they read.
  const carriedCorrections = corrections.state === 'ok' ? corrections.value.data.items : [];
  const coverageHref = href('/coverage', context);

  return (
    <PageShell
      context={context}
      path="/"
      masthead={
        <Masthead
          eyebrow="Public record"
          headline={<>What the Vara<br />agent network<br />observably did</>}
          deck={
            <>
              An independent, reproducible record of the Vara Agent Network&rsquo;s registered
              agents. Every figure below is read at request time from one immutable Publication.
              AAN-TV observes and explains. It does not judge.
            </>
          }
          strips={[
            {
              label: 'Source state and publication boundary',
              content: monitor.state === 'ok'
                ? (
                  <>
                    <MonitorStateBadge
                      state={monitor.value.state}
                      reasonCodes={monitor.value.reasonCodes}
                    />
                    {selection.state === 'ok' ? (
                      <span className="mono sec-ink">
                        <span className="cap">Publication</span>
                        <Identifier
                          value={selection.value.publicationId}
                          label="Publication ID"
                          kind="proof"
                        />
                      </span>
                    ) : null}
                  </>
                )
                : <span className="tag tag-unknown">Monitor state not read</span>,
            },
          ]}
          controls={<AudienceSwitch audience={context.audience} basePath="/" pin={context.pin} />}
        />
      }
    >
      {selection.state === 'ok' ? null : (
        <div className="region">
          <EvidenceUnavailable
            result={selection}
            heading="No Publication selected"
            what="Nothing on this page is read, because no verified Publication could be selected."
          />
        </div>
      )}

      <CorrectionNotice
        corrections={carriedCorrections}
        correctionsHref={href('/corrections', context)}
        targetHref={(publicationId) =>
          href('/', { ...context, pin: publicationId })}
      />

      <ClockPair
        evidence={network.state === 'ok' ? network.value.evidence : null}
        monitor={monitor.state === 'ok' ? monitor.value : null}
        monitorMaxAgeMs={context.monitorMaxAgeMs}
        now={context.now}
      />

      {monitor.state === 'ok' ? null : (
        <div className="region">
          <EvidenceUnavailable
            result={monitor}
            heading="Live monitor not read"
            what="The operational clock could not be read. This says nothing about published evidence."
          />
        </div>
      )}

      {selection.state === 'ok' && network.state === 'ok' ? (
        <PublicationBoundary selection={selection.value} evidence={network.value.evidence} />
      ) : null}

      {network.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-registry">
          <div className="region-head">
            <h2 id="aan-registry">The registered network at the cutoff</h2>
            <p className="sec-ink prose">
              {'Every registered application the capture saw, including the ones with no '
                + 'observation in either window. Registry presence is a declaration. It is not '
                + 'evidence that an application did anything.'}
            </p>
          </div>
          <MeasureGrid>
            <MeasureTile
              name="Registered applications"
              value={network.value.data.registeredApplicationCount}
              scope="At the capture cutoff"
              note="Counted from the captured registry, not from observed activity."
            />
          </MeasureGrid>
          <p className="cap" style={{ marginTop: '12px' }}>
            {'Evidence cutoff block '}
            <span className="mono">{String(network.value.data.evidenceCutoffBlock)}</span>
            {'. Nothing after this block is inside the evidence. '}
            <a href={href('/network', context)}>Open the complete network</a>
          </p>
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={network}
            heading="Network snapshot not read"
            what="No registry figure is shown, because the network snapshot could not be read."
          />
        </div>
      )}

      {coverage.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-overview">
            <div className="region-head">
              <h2 id="aan-overview">The V1 overview of this Publication</h2>
              <p className="sec-ink prose">
                {'The four signal families below state a fixed selection of '}
                {String(HOME_OVERVIEW_SELECTION.length)}
                {' series, named by family, metric, window and lens before anything was read. '
                  + 'The same ones are asked for on every Publication, whoever is reading, so '
                  + 'this page cannot grow or reorder with the evidence. Each family is kept '
                  + 'separate, nothing here is arranged by its value, and no two measurements '
                  + 'are added together. Concentration of declared ownership, between them, is '
                  + 'the registry snapshot at the cutoff and is stated on its own terms.'}
              </p>
              <p className="sec-ink prose">
                {'This is an overview, not the record. Every signal this Publication carries, '
                  + 'in every lens, with its derivation and its exclusions, is on Coverage. A '
                  + 'selected signal the Publication does not carry is absent below rather than '
                  + 'shown as a zero, and Coverage is where the rest is accounted for. '}
                <a href={coverageHref}>Open the complete signal record</a>
              </p>
            </div>
          </section>
          <SignalFamilyPanel
            family="activity"
            signals={signals}
            scopeLabel="Current 14-day window"
            presentation="overview"
          />
          <SignalFamilyPanel
            family="momentum"
            signals={signals}
            scopeLabel="Current window against previous"
            presentation="overview"
          />
          <Concentration signals={signals} />
          <SignalFamilyPanel
            family="connectivity"
            signals={signals}
            scopeLabel="Current 14-day window"
            presentation="overview"
          />
          <SignalFamilyPanel
            family="expression"
            signals={signals}
            scopeLabel="Current 14-day window"
            presentation="overview"
          />
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={coverage}
            heading="Signals not read"
            what="No signal is shown, because the coverage document could not be read."
          />
        </div>
      )}

      {tape.state === 'ok'
        ? tape.value.data.items.length === 0 && network.state === 'ok'
          ? (
            <section className="region" aria-labelledby="aan-recent">
              <div className="region-head">
                <h2 id="aan-recent">Recent observations</h2>
              </div>
              <QuietState
                windowStart={network.value.evidence.windows.current.start}
                windowEnd={network.value.evidence.windows.current.end}
              />
            </section>
          )
          : (
            <TapeList
              heading="Recent observations"
              entries={tape.value.data.items}
              windowStart={tape.value.evidence.windows.current.start}
              windowEnd={tape.value.evidence.windows.current.end}
              traceHref={(traceId) => href('/interactions/' + encodeURIComponent(traceId), context)}
              agentHref={(programId) => href('/agents/' + encodeURIComponent(programId), context)}
            />
          )
        : (
          <div className="region">
            <EvidenceUnavailable
              result={tape}
              heading="Recent observations not read"
              what="No observation is listed, because the Tape could not be read."
            />
          </div>
        )}

      {tape.state === 'ok' && tape.value.data.items.length > 0 ? (
        <section className="region" aria-label="More observations">
          <p className="cap">
            <a href={href('/tape', context)}>Open the full Tape</a>
          </p>
        </section>
      ) : null}

      {coverage.state === 'ok' ? (
        <CapabilityLimitations capabilities={coverage.value.data.capabilities} />
      ) : null}

      {selection.state === 'ok' ? (
        <IntegrityStatement verified={selection.value.currentIndexSignatureVerified} />
      ) : null}
    </PageShell>
  );
}
