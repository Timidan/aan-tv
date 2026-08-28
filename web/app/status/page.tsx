import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { StaleMonitorState } from '@/components/states/StaleMonitorState.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { ClockPair } from '@/components/status/ClockPair.tsx';
import { MonitorStateBadge, monitorStateMeaning } from '@/components/status/MonitorStateBadge.tsx';
import { parseNetworkSnapshot } from '@/lib/api/network.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { monitorFreshness } from '@/lib/format/time.ts';

/**
 * Status.
 *
 * Three different things, kept apart:
 *
 *   the live monitor    an operational document that moves on its own schedule;
 *   health at capture   what the source looked like when this Publication's
 *                       evidence was taken, sealed inside it;
 *   the current pointer which Publication the signed index currently names.
 *
 * The live clock can advance many times without any of the published evidence
 * changing, and this page is built so that reading it that way is the only
 * available reading. A monitor that has stopped reporting says nothing about a
 * Publication: published evidence is immutable and does not decay.
 */

export const dynamic = 'force-dynamic';

export default async function StatusPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const context = await resolvePageContext(await searchParams);
  const { monitor, selection } = context;

  const network = selection.state === 'ok'
    ? await readEvidence('getNetwork', selection.value, parseNetworkSnapshot)
    : selection;

  const freshness = monitor.state === 'ok'
    ? monitorFreshness(monitor.value.observedAt, context.now, context.monitorMaxAgeMs)
    : null;

  return (
    <PageShell
      context={context}
      path="/status"
      masthead={
        <Masthead
          eyebrow="Status"
          headline={<>Live monitor,<br />and published<br />evidence</>}
          deck={
            <>
              The monitor reports on itself and on the source it can reach. Published evidence is
              sealed in a Publication. A newer monitor time never means newer evidence, and the two
              are never shown as one reading.
            </>
          }
          strips={[
            {
              label: 'Live monitor state',
              content: monitor.state === 'ok'
                ? (
                  <MonitorStateBadge
                    state={monitor.value.state}
                    reasonCodes={monitor.value.reasonCodes}
                  />
                )
                : <span className="tag tag-unknown">Monitor state not read</span>,
            },
          ]}
          controls={
            <AudienceSwitch audience={context.audience} basePath="/status" pin={context.pin} />
          }
        />
      }
    >
      <ClockPair
        evidence={network.state === 'ok' ? network.value.evidence : null}
        monitor={monitor.state === 'ok' ? monitor.value : null}
        monitorMaxAgeMs={context.monitorMaxAgeMs}
        now={context.now}
      />

      {monitor.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-monitor">
          <div className="region-head">
            <h2 id="aan-monitor">The live monitor</h2>
            <p className="sec-ink prose">
              {'This is an operational document. It is written by the monitor, it is not part of '
                + 'any Publication, and it carries no observation count of its own.'}
            </p>
          </div>

          <p className="prose">{monitorStateMeaning(monitor.value.state)}</p>

          <KeyValueList
            columns
            entries={[
              {
                term: 'Checked at',
                value: (
                  <time dateTime={monitor.value.observedAt}>{monitor.value.observedAt}</time>
                ),
              },
              { term: 'State', value: monitor.value.state },
              {
                term: 'Reason codes',
                value: monitor.value.reasonCodes.length === 0
                  ? 'None recorded'
                  : monitor.value.reasonCodes.join(', '),
              },
              {
                term: 'Indexer head',
                value: monitor.value.indexerHead === null
                  ? 'Not read in this check'
                  : String(monitor.value.indexerHead),
              },
              {
                term: 'Finalized head',
                value: monitor.value.finalizedHead === null
                  ? 'Not read in this check'
                  : String(monitor.value.finalizedHead),
              },
              {
                term: 'Attempt',
                value: <Identifier value={monitor.value.attemptId} label="Monitor attempt" />,
                developerOnly: true,
              },
            ]}
          />

          {freshness?.state === 'stale' ? (
            <div style={{ marginTop: '14px' }}>
              <StaleMonitorState
                observedAt={monitor.value.observedAt}
                ageMs={freshness.ageMs}
                maxAgeMs={freshness.maxAgeMs}
              />
            </div>
          ) : null}
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={monitor}
            heading="Live monitor not read"
            what="The operational clock could not be read. This says nothing about published evidence, which is unchanged."
          />
        </div>
      )}

      <section className="region" aria-labelledby="aan-pointer">
        <div className="region-head">
          <h2 id="aan-pointer">What the monitor projects as current</h2>
          <p className="sec-ink prose">
            {'The monitor records which Publication it last projected as current. That is the '
              + 'monitor’s own note. The authority for the current Publication is the signed '
              + 'current index, read separately below.'}
          </p>
        </div>
        {monitor.state === 'ok' ? (
          <KeyValueList
            entries={[
              {
                term: 'Projected current Publication',
                value: monitor.value.currentPublicationId === null
                  ? 'None recorded in this check'
                  : (
                    <Identifier
                      value={monitor.value.currentPublicationId}
                      label="Projected current Publication"
                      kind="proof"
                    />
                  ),
              },
              {
                term: 'Projected evidence cutoff block',
                value: monitor.value.publicationEvidenceCutoffBlock === null
                  ? 'None recorded in this check'
                  : String(monitor.value.publicationEvidenceCutoffBlock),
              },
            ]}
          />
        ) : (
          <p className="sec-ink prose">The monitor document was not read, so it projects nothing here.</p>
        )}
      </section>

      {selection.state === 'ok' && network.state === 'ok' ? (
        <>
          <PublicationBoundary selection={selection.value} evidence={network.value.evidence} />

          <section className="region" aria-labelledby="aan-capture-health">
            <div className="region-head">
              <h2 id="aan-capture-health">Source health at capture</h2>
              <p className="sec-ink prose">
                {'What the capture recorded about the source when this Publication’s evidence was '
                  + 'taken. It is sealed inside the Publication, so it cannot move without '
                  + 'producing a different Publication, and it is not the live state above.'}
              </p>
            </div>
            <KeyValueList
              columns
              entries={[
                { term: 'Capture state', value: network.value.source.captureState },
                { term: 'Source', value: network.value.data.sourceId },
                {
                  term: 'Observed at',
                  value: (
                    <time dateTime={network.value.data.evidenceObservedAt}>
                      {network.value.data.evidenceObservedAt}
                    </time>
                  ),
                },
                {
                  term: 'Evidence cutoff block',
                  value: String(network.value.data.evidenceCutoffBlock),
                },
                {
                  term: 'Capture attempt',
                  value: (
                    <Identifier value={network.value.data.attemptId} label="Capture attempt" />
                  ),
                  developerOnly: true,
                },
              ]}
            />
          </section>
        </>
      ) : network.state === 'unavailable' ? (
        <div className="region">
          <EvidenceUnavailable
            result={network}
            heading="Published evidence not read"
            what="No publication boundary or capture health is shown, because the Publication could not be read."
          />
        </div>
      ) : null}

      <section className="region" aria-label="Related surfaces">
        <p className="cap">
          <a href={href('/developers', context)}>The status contract, and how to poll it</a>
          {' · '}
          <a href={href('/method', context)}>How evidence is produced</a>
        </p>
      </section>
    </PageShell>
  );
}
