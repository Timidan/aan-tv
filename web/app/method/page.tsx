import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { RelationshipLegend } from '@/components/graph/RelationshipLegend.tsx';
import { MethodInstrument } from '@/components/method/MethodInstrument.tsx';
import { WindowDiagram } from '@/components/method/WindowDiagram.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { parseMethod } from '@/lib/api/developer.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { SIGNAL_FAMILY_ORDER, SIGNAL_FAMILY_TEXT } from '@/lib/api/signals.ts';
import { TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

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

export const metadata = surfaceMetadata({
  title: 'Method',
  path: '/method',
  description:
    'The versioned rules that turn captured bytes into every figure this product publishes, pinned to the release that produced this Publication.',
});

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
        <SurfaceHeader
          context={context}
          route="/method"
          eyebrow="Method"
          headline={<>The rules,<br />and their version</>}
          deck="Every figure this product publishes comes from these rules applied to captured bytes."
          instrumentLabel="The pipeline, and the version each stage ran at"
          instrument={<MethodInstrument method={method.state === 'ok' ? method.value.data : null} />}
          panels={[
            {
              key: 'method',
              name: 'Method version',
              reading: 'declared',
              value: method.state === 'ok' ? method.value.data.config.methodVersion : null,
              scope: 'In force for this Publication',
              note: 'each pipeline stage versioned separately',
            },
            {
              key: 'window',
              name: 'Trailing window',
              reading: 'declared',
              value: method.state === 'ok'
                ? String(method.value.data.config.trailingWindowDays) + ' days'
                : null,
              scope: 'Half-open, and compared with the one before it',
              note: 'a boundary record belongs to exactly one window',
            },
            {
              key: 'release',
              name: 'Method release',
              reading: 'declared',
              value: method.state === 'ok'
                ? method.value.data.release.methodReleaseVersion
                : null,
              scope: 'What a clean-room recompute reproduces',
              note: 'source, lockfiles, runtime and build',
            },
          ]}
          panelsLabel="Versions in force for this Publication"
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
              <h2 id="aan-method-versions">Every version in force</h2>
            </div>
            <details className="disclosure">
              <summary>The exact version each stage of the pipeline ran at</summary>
              <div className="disclosure-body">
                <KeyValueList
                  columns
                  entries={[
                    { term: 'Method', value: method.value.data.config.methodVersion },
                    {
                      term: 'Identity resolution',
                      value: method.value.data.config.identityVersion,
                    },
                    {
                      term: 'Normalization',
                      value: method.value.data.config.normalizationVersion,
                    },
                    { term: 'Observation', value: method.value.data.config.observationVersion },
                    { term: 'Trace construction', value: method.value.data.config.traceVersion },
                    { term: 'Explanation', value: method.value.data.config.explanationVersion },
                    {
                      term: 'Trailing window',
                      value: String(method.value.data.config.trailingWindowDays)
                        + ' days, half-open',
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
              </div>
            </details>
          </section>

          <section className="region" aria-labelledby="aan-method-windows">
            <div className="region-head">
              <h2 id="aan-method-windows">Windows and comparison</h2>
            </div>
            <WindowDiagram windows={method.value.evidence.windows} />
            <details className="disclosure">
              <summary>What a comparison between two windows does and does not say</summary>
              <div className="disclosure-body">
                <p className="prose">
                  The same measurement in both windows, and the difference. A direction, not a trend or a forecast.
                </p>
                <p className="prose" style={{ marginTop: '10px' }}>
                  A window that measured nothing is a result. A window that could not be measured says no measurement.
                </p>
              </div>
            </details>
          </section>

          <section className="region" aria-labelledby="aan-method-signals">
            <div className="region-head">
              <h2 id="aan-method-signals">The five signal families</h2>
              <p className="sec-ink prose">Five separate measurements, never added or reduced to one figure.</p>
            </div>
            <ul className="limits">
              {SIGNAL_FAMILY_ORDER.map((family) => (
                <li key={family}>
                  <span className="cap">{SIGNAL_FAMILY_TEXT[family].label}</span>
                  <span>{SIGNAL_FAMILY_TEXT[family].meaning}</span>
                </li>
              ))}
            </ul>
            <p className="sec-ink prose" style={{ marginTop: '12px' }}>
              {'The audience control adds identifiers, digests and schema names to a page. '
                + 'Both projections carry the same claims.'}
            </p>
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/coverage', context)}>
                Every derivation, with its exclusions, on the Coverage surface
              </a>
            </p>
          </section>

          <div className="region">
            <RelationshipLegend />
            <p className="cap cr-boundary">Three classes, kept apart everywhere.</p>
          </div>

          <section className="region" aria-labelledby="aan-method-objects">
            <div className="region-head">
              <h2 id="aan-method-objects">The context rule, and the objects it produces</h2>
              <p className="sec-ink prose">
                A Context Cluster is formed by a published proximity rule; its thresholds travel with every cluster.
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
            <p className="cap" style={{ marginTop: '12px' }}>A context edge never counts as activity or connectivity.</p>
          </section>

          <section className="region" aria-labelledby="aan-method-release">
            <div className="region-head">
              <h2 id="aan-method-release">The pinned release</h2>
              <p className="sec-ink prose">What a clean-room recompute reproduces.</p>
            </div>
            <details className="disclosure">
              <summary>The exact source, lockfiles, runtime and build</summary>
              <div className="disclosure-body">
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

              </div>
            </details>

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
            what="No version or digest is shown."
          />
        </div>
      )}
    </PageShell>
  );
}
