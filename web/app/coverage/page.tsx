import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import { CapabilityMatrix } from '@/components/coverage/CapabilityMatrix.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import {
  countedAccounting,
  signalLensLabel,
  SIGNAL_FAMILY_ORDER,
  type Signal,
} from '@/lib/api/signals.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { windowLabel } from '@/lib/format/time.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Coverage.
 *
 * What the captured source can and cannot answer, and exactly how each signal
 * was derived from it. This is where an exclusion becomes visible: every signal
 * carries how many candidates it started from, how many it counted, and the
 * reason code for each one it left out.
 *
 * A capability whose state is unknown or ambiguous is reported as such. It is
 * never rounded to available and never quietly dropped from the list.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Coverage',
  path: '/coverage',
  description:
    'What this product measures, what it does not, and the derivation and exclusions behind every signal the Publication carries.',
});

/** How a capability state reads, and what it licenses a surface to say. */
const CAPABILITY_STATE_TEXT: Readonly<Record<string, string>> = {
  available: 'The probe reached this and got a usable value. Surfaces may report it.',
  unavailable: 'The probe reached the source and this was not there. No surface reports it.',
  ambiguous: 'The probe got a value this Method cannot interpret without guessing, so nothing is derived from it.',
  probe_failed: 'The probe itself did not complete, so the state of this capability is unknown rather than negative.',
};

export default async function CoveragePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const context = await resolvePageContext(await searchParams);
  const coverage = context.selection.state === 'ok'
    ? await readEvidence('getCoverage', context.selection.value, parseCoverage)
    : context.selection;

  const signals = coverage.state === 'ok' ? coverage.value.data.signals : [];
  // The count this surface exists to state: how many carried series have no
  // measurement. It is a count of records, and never a share of them.
  const withoutMeasurement = signals
    .filter((signal) => signal.measure.kind === 'unavailable').length;

  return (
    <PageShell
      context={context}
      path="/coverage"
      masthead={
        <SurfaceHeader
          context={context}
          route="/coverage"
          eyebrow="Coverage"
          headline={<>What the capture<br />can and cannot<br />answer</>}
          deck="Everything this product does not publish traces back to a line on this page."
          instrumentLabel="Every capability probed for this Publication"
          instrument={
            <CapabilityMatrix
              capabilities={coverage.state === 'ok' ? coverage.value.data.capabilities : null}
            />
          }
          panels={[
            {
              key: 'probed',
              name: 'Capabilities probed',
              reading: 'observed',
              value: coverage.state === 'ok'
                ? formatCount(coverage.value.data.capabilities.length)
                : null,
              scope: 'Recorded by the capability contract',
              note: coverage.state === 'ok' ? 'probe set and schema hashed' : 'not read',
            },
            {
              key: 'records',
              name: 'Signal records carried',
              reading: 'observed',
              value: coverage.state === 'ok' ? formatCount(signals.length) : null,
              scope: 'In this Publication, in every lens',
              note: 'a record with no measurement is never a zero',
            },
            {
              key: 'unmeasured',
              name: 'Carried with no measurement',
              reading: 'observed',
              value: coverage.state === 'ok' ? formatCount(withoutMeasurement) : null,
              scope: 'Of the signal records above',
              note: 'each states its own recorded reason',
            },
            {
              key: 'source',
              name: 'Probed source',
              reading: 'operational',
              kind: 'term',
              value: coverage.state === 'ok' ? coverage.value.data.sourceId : null,
              scope: 'At the time the contract was taken',
              note: 'what the probe reported, never a judgment',
            },
          ]}
          panelsLabel="Readings on the capability contract"
          controls={
            <AudienceSwitch audience={context.audience} basePath="/coverage" pin={context.pin} />
          }
        />
      }
    >
      {coverage.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-capability-contract">
            <div className="region-head">
              <h2 id="aan-capability-contract">The capability contract, line by line</h2>
            </div>
            <details className="disclosure">
              <summary>Every capability, with the state and reason the contract recorded</summary>
              <div className="disclosure-body">
                <p className="cap">
                  {'Probed against ' + coverage.value.data.sourceId + ' at '}
                  <time dateTime={coverage.value.data.observedAt}>
                    {coverage.value.data.observedAt}
                  </time>
                </p>
                <table className="aan-table">
                  <caption>
                    Every capability probed for this Publication, with the state and reason the
                    contract recorded.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Capability</th>
                      <th scope="col">State</th>
                      <th scope="col">What that means</th>
                      <th scope="col" className="dev-only">Reason code</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coverage.value.data.capabilities.map((capability) => (
                      <tr key={capability.key}>
                        <th scope="row">{capability.key}</th>
                        <td>
                          <span
                            className={capability.state === 'available'
                              ? 'tag tag-proof'
                              : 'tag tag-unknown'}
                          >
                            {capability.state.split('_').join(' ')}
                          </span>
                        </td>
                        <td>
                          {CAPABILITY_STATE_TEXT[capability.state]
                            ?? 'State recorded by the probe.'}
                        </td>
                        <td className="dev-only">{capability.reasonCode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="proof-block dev-only" style={{ marginTop: '14px' }}>
                  <span className="cap">Source schema · SHA-256</span>
                  <Identifier
                    value={coverage.value.data.schemaSha256}
                    label="Source schema hash"
                    kind="proof"
                  />
                  <span className="cap">Probe query set · SHA-256</span>
                  <Identifier
                    value={coverage.value.data.querySetSha256}
                    label="Query set hash"
                    kind="proof"
                  />
                  <span className="cap">Coverage contract · SHA-256</span>
                  <Identifier
                    value={coverage.value.data.coverageContractSha256}
                    label="Coverage contract hash"
                    kind="proof"
                  />
                </div>
              </div>
            </details>
          </section>

          {SIGNAL_FAMILY_ORDER.map((family) => (
            <SignalFamilyPanel
              key={family}
              family={family}
              signals={signals}
              scopeLabel={windowLabel(coverage.value.evidence.windows.current, 'current')}
            />
          ))}

          <section className="region" aria-labelledby="aan-exclusions">
            <div className="region-head">
              <h2 id="aan-exclusions">Exclusions, by signal</h2>
            </div>
            <details className="disclosure">
              <summary>
                Candidates each signal left out, and the reason recorded for leaving them out
              </summary>
              <div className="disclosure-body">
                <p className="cap">
                  {'A measured signal states how many candidates it started from and how many it '
                    + 'counted. A signal with no measurement carries no accounting at all, and '
                    + 'none is invented for it.'}
                </p>
                <ExclusionTable signals={signals} />
              </div>
            </details>
          </section>

          <section className="region" aria-labelledby="aan-coverage-proof">
            <div className="region-head">
              <h2 id="aan-coverage-proof">Check this contract</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this contract was read under</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={coverage.value.evidence}
                  />
                ) : null}
              </div>
            </details>
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/method', context)}>The rules these signals follow</a>
              {' · '}
              <a href={href('/developers', context)}>The schemas and the input pack</a>
            </p>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={coverage}
            heading="Coverage not read"
            what="No capability or derivation is shown."
          />
        </div>
      )}
    </PageShell>
  );
}

function ExclusionTable({ signals }: { readonly signals: readonly Signal[] }) {
  const rows = signals.flatMap((signal) => {
    // An unavailable signal carries no accounting at all. Its exclusions, if it
    // ever carried one, are still listed, but the counted-of-candidates cell
    // says there is no accounting rather than subtracting one null from another.
    const counted = countedAccounting(signal);
    return signal.derivation.exclusions.map((exclusion) => ({
      key: signal.observationId + ':' + exclusion.reasonCode,
      family: signal.family,
      metric: signal.metric,
      lensLabel: signalLensLabel(signal.lens),
      reasonCode: exclusion.reasonCode,
      count: exclusion.count,
      counted,
    }));
  });

  if (rows.length === 0) {
    return (
      <p className="sec-ink prose">
        {'No signal in this Publication excluded a candidate. Each one counted every candidate '
          + 'its rule considered.'}
      </p>
    );
  }

  return (
    <table className="aan-table">
      <caption>Candidates each signal left out, and the reason recorded for leaving them out.</caption>
      <thead>
        <tr>
          <th scope="col">Metric</th>
          <th scope="col">Lens</th>
          <th scope="col">Family</th>
          <th scope="col">Excluded</th>
          <th scope="col">Counted of candidates</th>
          <th scope="col">Reason</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.metric.split('_').join(' ')}</th>
            <td>{row.lensLabel}</td>
            <td>{row.family}</td>
            <td>{formatCount(row.count)}</td>
            <td>
              {row.counted === null
                ? 'No accounting'
                : formatCount(row.counted.includedCount) + ' of '
                  + formatCount(row.counted.candidateCount)}
            </td>
            <td>{row.reasonCode}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
