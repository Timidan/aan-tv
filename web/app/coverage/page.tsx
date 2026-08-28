import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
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

  return (
    <PageShell
      context={context}
      path="/coverage"
      masthead={
        <Masthead
          eyebrow="Coverage"
          headline={<>What the capture<br />can and cannot<br />answer</>}
          deck={
            <>
              The capability contract is captured evidence: it records what the source was probed
              for and what it reported. Everything this product does not publish traces back to a
              line on this page.
            </>
          }
          controls={
            <AudienceSwitch audience={context.audience} basePath="/coverage" pin={context.pin} />
          }
        />
      }
    >
      {coverage.state === 'ok' && context.selection.state === 'ok' ? (
        <PublicationBoundary
          selection={context.selection.value}
          evidence={coverage.value.evidence}
        />
      ) : null}

      {coverage.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-capability-contract">
            <div className="region-head">
              <h2 id="aan-capability-contract">The capability contract</h2>
              <p className="sec-ink prose">
                {'Probed against ' + coverage.value.data.sourceId + ' at '}
                <time dateTime={coverage.value.data.observedAt}>
                  {coverage.value.data.observedAt}
                </time>
                {'. The probe set and the source schema are hashed, so this contract can be '
                  + 'compared with the one a later capture recorded.'}
              </p>
            </div>

            <table className="graph-table">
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
                        className={capability.state === 'available' ? 'tag tag-proof' : 'tag tag-unknown'}
                      >
                        {capability.state.split('_').join(' ')}
                      </span>
                    </td>
                    <td>{CAPABILITY_STATE_TEXT[capability.state] ?? 'State recorded by the probe.'}</td>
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
          </section>

          {SIGNAL_FAMILY_ORDER.map((family) => (
            <SignalFamilyPanel
              key={family}
              family={family}
              signals={signals}
              scopeLabel="Current 14-day window"
            />
          ))}

          <section className="region" aria-labelledby="aan-exclusions">
            <div className="region-head">
              <h2 id="aan-exclusions">Exclusions, by signal</h2>
              <p className="sec-ink prose">
                {'A measured signal states how many candidates it started from and how many it '
                  + 'counted. The difference is listed here with the reason for each exclusion, '
                  + 'so a count can be checked against the set it came from. A signal with no '
                  + 'measurement carries no accounting at all, and none is invented for it.'}
              </p>
            </div>
            <ExclusionTable signals={signals} />
          </section>

          <section className="region" aria-label="Related surfaces">
            <p className="cap">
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
            what="No capability or derivation is shown, because the coverage document could not be read from this Publication."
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
    <table className="graph-table">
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
