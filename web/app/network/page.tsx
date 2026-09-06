import { Identifier } from '@/components/evidence/Identifier.tsx';
import { LastActivity } from '@/components/evidence/LastActivity.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { RegistryField } from '@/components/home/RegistryField.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { registeredPrograms } from '@/lib/api/activity.ts';
import { parseNetworkCounts } from '@/lib/api/network.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readAllPrograms } from '@/lib/api/programs.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { fieldStateCounts, registryField } from '@/lib/home/dashboard.ts';
import { declaredOwnerGroups, lifecycleGroups } from '@/lib/network/distributions.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * The network as a whole.
 *
 * Two registered counts that are never added together, the field of every
 * registered program, the declared fields summarised, and the last activity
 * the capture holds anywhere. The register itself, row by row, is Programs.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Network',
  path: '/network',
  description:
    'The Vara Agent Network as a whole: registered programs and registered participants as separate counts, the declared fields summarised, and the last activity the capture holds.',
});

export default async function NetworkPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);

  const [network, programs] = context.selection.state === 'ok'
    ? await Promise.all([
      readEvidence('getNetwork', context.selection.value, parseNetworkCounts),
      readAllPrograms(context.selection.value),
    ])
    : [context.selection, context.selection];

  const registered = programs.state === 'ok' ? registeredPrograms(programs.value.data) : [];
  const cells = registryField(registered);
  const counts = fieldStateCounts(cells);
  const owners = declaredOwnerGroups(registered);
  const largestGroup = owners.reduce((max, group) => Math.max(max, group.count), 0);
  const declaredId = domId('network-declared');

  return (
    <PageShell
      context={context}
      path="/network"
      masthead={
        <SurfaceHeader
          context={context}
          route="/network"
          eyebrow="Network"
          headline={<>The whole<br />register</>}
          deck="Registered programs and registered participants are two facts, and neither is added to the other."
          instrumentLabel="The captured registry, drawn as a field"
          instrument={programs.state === 'ok' ? (
            <RegistryField cells={cells} networkHref={href('/programs', context)} />
          ) : (
            <p className="sec-ink">Programs not read. Nothing is drawn in their place.</p>
          )}
          panels={[
            {
              key: 'programs',
              name: 'Registered programs',
              reading: 'declared',
              value: network.state === 'ok'
                ? formatCount(network.value.data.registeredProgramCount)
                : null,
              scope: 'At the capture cutoff',
              note: 'A declaration, not behaviour.',
            },
            {
              key: 'participants',
              name: 'Registered participants',
              reading: 'declared',
              value: network.state === 'ok'
                ? formatCount(network.value.data.registeredParticipantCount)
                : null,
              scope: 'At the capture cutoff',
              note: 'operator identities, not programs',
            },
            {
              key: 'current',
              name: 'Named this window',
              reading: 'observed',
              value: programs.state === 'ok' ? formatCount(counts.current) : null,
              scope: 'Current window',
              note: 'previous window only ' + formatCount(counts.previous_only),
            },
            {
              key: 'unobserved',
              name: 'Named by no observation',
              reading: 'observed',
              value: programs.state === 'ok' ? formatCount(counts.none) : null,
              scope: 'Across both captured windows',
              note: 'Measured, not missing.',
            },
          ]}
          panelsLabel="Readings on the captured registry"
          controls={
            <AudienceSwitch audience={context.audience} basePath="/network" pin={context.pin} />
          }
        />
      }
    >
      {network.state === 'ok' ? (
        <section className="region" aria-label="Last activity anywhere on the network">
          <LastActivity
            historical={network.value.data.historicalLatestInteraction}
            headingId="aan-last-activity"
          />
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable result={network} heading="Network not read" what="No count is shown." />
        </div>
      )}

      {programs.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby={declaredId}>
            <div className="region-head">
              <h2 id={declaredId}>Declared status</h2>
            </div>
            <ul className="chips" aria-label="Declared lifecycle status, as counted at the cutoff">
              {lifecycleGroups(registered).map((group) => (
                <li className="chip" key={group.key}>
                  <span>{group.label}</span>
                  <b>{formatCount(group.count)}</b>
                </li>
              ))}
            </ul>
            <p className="cap" style={{ marginTop: '10px' }}>
              {'Self-authored registry fields. '
                + formatCount(owners.length) + ' distinct declared owners; the largest group holds '
                + formatCount(largestGroup) + ' programs. Not evidence of common control.'}
            </p>
            <details className="disclosure">
              <summary>Declared owners, in Publication order</summary>
              <div className="disclosure-body">
                <table className="aan-table">
                  <caption className="sr-only">Programs per declared owner</caption>
                  <thead>
                    <tr>
                      <th scope="col">Declared owner</th>
                      <th scope="col" className="num">Programs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {owners.map((group) => (
                      <tr key={group.key}>
                        <th scope="row">
                          <Identifier value={group.label} label="Declared owner address" />
                        </th>
                        <td className="num mono">{formatCount(group.count)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/programs', context)}>
                {'The register, row by row · ' + formatCount(registered.length) + ' registered programs'}
              </a>
              {' · '}
              <a href={href('/agents', context)}>Every registered participant</a>
            </p>
          </section>

          <section className="region" aria-labelledby="aan-network-proof">
            <div className="region-head">
              <h2 id="aan-network-proof">Check this snapshot</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary and the snapshot inputs</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={programs.value.evidence}
                  />
                ) : null}
                {network.state === 'ok' ? (
                  <dl className="dev-only">
                    {network.value.data.digests.map((digest) => (
                      <div className="kv" key={digest.name}>
                        <dt>{digest.name}</dt>
                        <dd>
                          <Identifier
                            value={digest.sha256}
                            label={digest.name + ' hash'}
                            kind="proof"
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            </details>
          </section>
        </>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={programs}
            heading="Programs not read"
            what="No program is listed."
          />
        </div>
      )}
    </PageShell>
  );
}
