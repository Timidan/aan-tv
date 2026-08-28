import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseMethod } from '@/lib/api/developer.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { SIGNAL_FAMILY_ORDER, SIGNAL_FAMILY_TEXT } from '@/lib/api/signals.ts';
import { EDGE_CLASSES, EDGE_CLASS_ORDER, TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';

/**
 * The Method.
 *
 * The versioned rules that turn captured bytes into everything else, pinned to
 * the exact source release that produced this Publication. Nothing on this page
 * is written from memory: the versions, the window length and the release
 * digests are read from the Publication itself, so the page cannot describe a
 * Method other than the one the evidence was built with.
 */

export const dynamic = 'force-dynamic';

export default async function MethodPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const context = await resolvePageContext(await searchParams);
  const method = context.selection.state === 'ok'
    ? await readEvidence('getMethod', context.selection.value, parseMethod)
    : context.selection;

  return (
    <PageShell
      context={context}
      path="/method"
      masthead={
        <Masthead
          eyebrow="Method"
          headline={<>The rules,<br />and their version</>}
          deck={
            <>
              Every figure this product publishes comes from these rules applied to captured bytes.
              The rules are versioned, the release is pinned, and both are read from the same
              Publication as the evidence they produced.
            </>
          }
          controls={
            <AudienceSwitch audience={context.audience} basePath="/method" pin={context.pin} />
          }
        />
      }
    >
      {method.state === 'ok' && context.selection.state === 'ok' ? (
        <PublicationBoundary
          selection={context.selection.value}
          evidence={method.value.evidence}
        />
      ) : null}

      {method.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-method-versions">
            <div className="region-head">
              <h2 id="aan-method-versions">Versions in force for this Publication</h2>
              <p className="sec-ink prose">
                {'Each stage of the pipeline is versioned separately, so a change to one of them '
                  + 'is visible without reading a changelog.'}
              </p>
            </div>
            <KeyValueList
              columns
              entries={[
                { term: 'Method', value: method.value.data.config.methodVersion },
                { term: 'Identity resolution', value: method.value.data.config.identityVersion },
                { term: 'Normalization', value: method.value.data.config.normalizationVersion },
                { term: 'Observation', value: method.value.data.config.observationVersion },
                { term: 'Trace construction', value: method.value.data.config.traceVersion },
                { term: 'Explanation', value: method.value.data.config.explanationVersion },
                {
                  term: 'Trailing window',
                  value: String(method.value.data.config.trailingWindowDays) + ' days, half-open',
                },
                {
                  term: 'Capture cutoff',
                  value: (
                    <time dateTime={method.value.data.config.cutoffAt}>
                      {method.value.data.config.cutoffAt}
                    </time>
                  ),
                },
              ]}
            />
          </section>

          <section className="region" aria-labelledby="aan-method-windows">
            <div className="region-head">
              <h2 id="aan-method-windows">Windows and comparison</h2>
            </div>
            <p className="prose">
              {'Evidence is bounded to two windows of equal length: the current window and the '
                + 'one immediately before it. Both are half-open, so a record on the boundary '
                + 'belongs to exactly one of them and no record is counted twice.'}
            </p>
            <p className="prose" style={{ marginTop: '10px' }}>
              {'A comparison is the same measurement taken in both windows, and the difference '
                + 'between the two counts. It is a direction between two windows. It is not a '
                + 'trend, not a forecast, and it says nothing about why two counts differ.'}
            </p>
            <p className="prose" style={{ marginTop: '10px' }}>
              {'A window that measured nothing is a result. The source responded, the boundary is '
                + 'exact, and nothing was inside it. That is different from a window this product '
                + 'could not measure, which is reported as having no measurement.'}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-method-signals">
            <div className="region-head">
              <h2 id="aan-method-signals">The five signal families</h2>
              <p className="sec-ink prose">
                {'Five separate measurements of five separate things. They are never added, '
                  + 'weighted, or reduced to one figure, because there is no supported way to '
                  + 'compare a registry count with a message count.'}
              </p>
            </div>
            <ul className="limits">
              {SIGNAL_FAMILY_ORDER.map((family) => (
                <li key={family}>
                  <span className="cap">{SIGNAL_FAMILY_TEXT[family].label}</span>
                  <span>{SIGNAL_FAMILY_TEXT[family].meaning}</span>
                </li>
              ))}
            </ul>
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/coverage', context)}>
                Every derivation, with its exclusions, on the Coverage surface
              </a>
            </p>
          </section>

          <section className="region" aria-labelledby="aan-method-relationships">
            <div className="region-head">
              <h2 id="aan-method-relationships">Relationship classes</h2>
              <p className="sec-ink prose">
                {'Three classes, kept apart everywhere. A relationship carried by a source field '
                  + 'and a grouping formed by a proximity rule are different things and are never '
                  + 'presented as one.'}
              </p>
            </div>
            <ul className="limits">
              {EDGE_CLASS_ORDER.map((edgeClass) => (
                <li key={edgeClass}>
                  <span className="cap">
                    {EDGE_CLASSES[edgeClass].label + ' · ' + EDGE_CLASSES[edgeClass].marker}
                  </span>
                  <span>{EDGE_CLASSES[edgeClass].meaning}</span>
                  <span>{EDGE_CLASSES[edgeClass].boundary}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="region" aria-labelledby="aan-method-objects">
            <div className="region-head">
              <h2 id="aan-method-objects">The context rule, and the objects it produces</h2>
              <p className="sec-ink prose">
                {'A Context Cluster is a different object from a Trace. It is formed by a '
                  + 'published proximity rule over records that share a registered program inside '
                  + 'a stated time window. The exact thresholds travel with every cluster and are '
                  + 'shown on the cluster itself, so the rule is never described in general terms '
                  + 'here and applied differently there.'}
              </p>
            </div>
            <ul className="limits">
              {(['observed_trace', 'verified_trace', 'mixed_trace', 'context_cluster'] as const)
                .map((kind) => (
                  <li key={kind}>
                    <span className="cap">{TRACE_KIND_TEXT[kind].label}</span>
                    <span>{TRACE_KIND_TEXT[kind].meaning}</span>
                  </li>
                ))}
            </ul>
            <p className="prose" style={{ marginTop: '12px' }}>
              {'A context edge never counts as activity or connectivity. Those families count '
                + 'records the source named directly, and a grouping formed by a rule is not one '
                + 'of them.'}
            </p>
          </section>

          <section className="region" aria-labelledby="aan-method-release">
            <div className="region-head">
              <h2 id="aan-method-release">The pinned release</h2>
              <p className="sec-ink prose">
                {'The exact source, lockfiles, runtime and build that produced this Publication. '
                  + 'These are what a clean-room recompute reproduces.'}
              </p>
            </div>
            <KeyValueList
              columns
              entries={[
                {
                  term: 'Method release',
                  value: method.value.data.release.methodReleaseVersion,
                },
                { term: 'Source commit', value: method.value.data.release.sourceCommit },
                { term: 'Source tree', value: method.value.data.release.sourceTree },
                {
                  term: 'Runtime',
                  value: method.value.data.release.runtime.node + ' on '
                    + method.value.data.release.runtime.platform + ' '
                    + method.value.data.release.runtime.architecture,
                },
                {
                  term: 'Build · SHA-256',
                  value: (
                    <Identifier
                      value={method.value.data.release.buildSha256}
                      label="Build hash"
                      kind="proof"
                    />
                  ),
                },
                {
                  term: 'Source release · SHA-256',
                  value: (
                    <Identifier
                      value={method.value.data.release.sourceRelease.sha256}
                      label="Source release hash"
                      kind="proof"
                    />
                  ),
                  developerOnly: true,
                },
              ]}
            />

            <div className="proof-block dev-only">
              <span className="cap">Lockfiles</span>
              <dl>
                {method.value.data.release.lockfiles.map((lockfile) => (
                  <div className="kv" key={lockfile.path}>
                    <dt>{lockfile.path}</dt>
                    <dd>
                      <Identifier
                        value={lockfile.sha256}
                        label={lockfile.path + ' hash'}
                        kind="proof"
                      />
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/developers', context)}>Recompute this Publication yourself</a>
            </p>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={method}
            heading="Method not read"
            what="No version or digest is shown, because the Method document could not be read from this Publication."
          />
        </div>
      )}
    </PageShell>
  );
}
