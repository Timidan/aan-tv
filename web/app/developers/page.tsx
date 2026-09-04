import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { InterfaceMap } from '@/components/developers/InterfaceMap.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { INTAKE_ROUTES } from '@/lib/api/contracts/intake-routes.ts';
import { ROUTES } from '@/lib/api/contracts/routes.ts';
import { parseInputPack, parseSchemaInventory } from '@/lib/api/developer.ts';
import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import { formatBytes, formatCount } from '@/lib/format/measure.ts';
import {
  INTEGRITY_LANGUAGE,
  OFFLINE_VERIFICATION_COMMANDS,
  RECOMPUTE_MEANING,
} from '@/lib/provenance/integrity.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Developers.
 *
 * Everything a machine consumer needs to stop trusting this page: the OpenAPI
 * documents, the schemas the responses validate against, the feeds, the exact
 * public input pack a Publication was built from, how to verify its signature
 * against a key obtained elsewhere, and how to recompute it offline and compare
 * the result.
 *
 * The route table on this page is the generated one. It cannot drift from what
 * the client actually calls, because it is the same table the client calls
 * through.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Developers',
  path: '/developers',
  description:
    'OpenAPI documents, schemas, feeds, the input pack, and how to verify and recompute a Publication without taking this site’s word for anything.',
});

export default async function DevelopersPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const context = await resolvePageContext(await searchParams);
  const selection = context.selection;

  const schemas = selection.state === 'ok'
    ? await readEvidence('listSchemas', selection.value, parseSchemaInventory)
    : selection;
  const inputPack = selection.state === 'ok'
    ? await readEvidence('getPublicationInputPack', selection.value, parseInputPack, {
      pathParams: { publicationId: selection.value.publicationId },
    })
    : selection;

  const readRoutes = Object.entries(ROUTES).sort(([left], [right]) => (left < right ? -1 : 1));
  const intakeRoutes = Object.entries(INTAKE_ROUTES)
    .sort(([left], [right]) => (left < right ? -1 : 1));

  return (
    <PageShell
      context={context}
      path="/developers"
      masthead={
        <SurfaceHeader
          context={context}
          route="/developers"
          eyebrow="Developers"
          headline={<>Verify it<br />without us</>}
          deck="Nothing below asks you to take this page’s word for anything."
          instrumentLabel="How to recompute a Publication, and the two interfaces"
          instrument={<InterfaceMap />}
          panels={[
            {
              key: 'routes',
              name: 'Read routes',
              reading: 'operational',
              value: formatCount(readRoutes.length),
              scope: 'The generated table this client calls through',
              note: 'each pinned to one Publication',
            },
            {
              key: 'intake',
              name: 'Intake routes',
              reading: 'operational',
              value: formatCount(intakeRoutes.length),
              scope: 'A separate document on a separate base URL',
              note: 'separate base URL, private submissions',
            },
            {
              key: 'pack',
              name: 'Input pack files',
              reading: 'declared',
              value: inputPack.state === 'ok'
                ? formatCount(inputPack.value.data.entryCount)
                : null,
              scope: 'What this Publication was built from',
              note: inputPack.state === 'ok'
                ? formatBytes(inputPack.value.data.totalBytes) + ', addressed by digest'
                : 'inventory not read',
            },
          ]}
          panelsLabel="Readings on the published interfaces"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/developers"
              pin={context.pin}
            />
          }
        />
      }
    >
      <section className="region" aria-labelledby="aan-openapi">
        <div className="region-head">
          <h2 id="aan-openapi">Contracts</h2>
          <p className="sec-ink prose">
            Two OpenAPI 3.1 documents: public immutable reads, and private intake on its own base URL.
          </p>
        </div>
        <KeyValueList
          entries={[
            { term: 'Read interface OpenAPI', value: <code className="mono">{ROUTES.getOpenApi.path}</code> },
            {
              term: 'Intake interface OpenAPI',
              value: <code className="mono">{INTAKE_ROUTES.getIntakeOpenApi.path}</code>,
            },
            { term: 'Discovery', value: <code className="mono">{ROUTES.getWellKnown.path}</code> },
            { term: 'Live monitor clock', value: <code className="mono">{ROUTES.getStatus.path}</code> },
            {
              term: 'Signed current Publication index',
              value: <code className="mono">{ROUTES.getCurrentPublication.path}</code>,
            },
            { term: 'Observation feed', value: <code className="mono">{ROUTES.getTapeFeed.path}</code> },
            { term: 'Edition feed', value: <code className="mono">{ROUTES.getEditionFeed.path}</code> },
          ]}
        />
      </section>

      <section className="region" aria-labelledby="aan-routes">
        <div className="region-head">
          <h2 id="aan-routes">Read routes</h2>
          <p className="sec-ink prose">
            Every evidence read is pinned to one Publication. Only the live monitor clock answers about now.
          </p>
        </div>
        <details className="disclosure">
              <summary>The generated read route table this client calls through</summary>
              <div className="disclosure-body">
            <table className="aan-table">
              <caption>The generated read route table this client calls through.</caption>
              <thead>
                <tr>
                  <th scope="col">Operation</th>
                  <th scope="col">Method</th>
                  <th scope="col">Path</th>
                  <th scope="col">Query parameters</th>
                </tr>
              </thead>
              <tbody>
                {readRoutes.map(([operationId, route]) => (
                  <tr key={operationId}>
                    <th scope="row">{operationId}</th>
                    <td>{route.method}</td>
                    <td><code className="mono">{route.path}</code></td>
                    <td>
                      {route.queryParams.length === 0
                        ? 'none'
                        : [...route.queryParams].join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
              </div>
            </details>
      </section>

      <section className="region" aria-labelledby="aan-intake-routes">
        <div className="region-head">
          <h2 id="aan-intake-routes">Intake routes</h2>
          <p className="sec-ink prose">
            Separate base URL. No submitted text is in any read response; a receipt token travels in a body, never a path.
          </p>
        </div>
        <details className="disclosure">
              <summary>The generated intake route table, which no read route can reach</summary>
              <div className="disclosure-body">
            <table className="aan-table">
              <caption>The generated intake route table, which no read route can reach.</caption>
              <thead>
                <tr>
                  <th scope="col">Operation</th>
                  <th scope="col">Method</th>
                  <th scope="col">Path</th>
                </tr>
              </thead>
              <tbody>
                {intakeRoutes.map(([operationId, route]) => (
                  <tr key={operationId}>
                    <th scope="row">{operationId}</th>
                    <td>{route.method}</td>
                    <td><code className="mono">{route.path}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
              </div>
            </details>
      </section>

      {schemas.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-schemas">
          <div className="region-head">
            <h2 id="aan-schemas">Schemas</h2>
            <p className="sec-ink prose">
              Bundled with this Publication, with digests. Source publication travels inside it; runtime describes the interface.
            </p>
          </div>
          <details className="disclosure">
              <summary>Every schema bundled with this Publication, with its digest</summary>
              <div className="disclosure-body">
            <table className="aan-table">
                <caption>Schemas in the selected Publication, with digests and download paths.</caption>
                <thead>
                  <tr>
                    <th scope="col">Schema</th>
                    <th scope="col">Version</th>
                    <th scope="col">Source</th>
                    <th scope="col">Bytes</th>
                    <th scope="col">SHA-256</th>
                    <th scope="col">Path</th>
                  </tr>
                </thead>
                <tbody>
                  {schemas.value.data.map((schema) => (
                    <tr key={schema.name + ':' + String(schema.version)}>
                      <th scope="row">{schema.name}</th>
                      <td>{String(schema.version)}</td>
                      <td>{schema.source}</td>
                      <td>{formatCount(schema.bytes)}</td>
                      <td>
                        <Identifier value={schema.sha256} label={schema.name + ' hash'} kind="proof" />
                      </td>
                      <td>
                        <a className="mono" data-interface="true" href={schema.url}>
                          <span aria-hidden="true">{schema.url}</span>
                          <span className="sr-only">{'Open the schema ' + schema.name}</span>
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </details>
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={schemas}
            heading="Schema inventory not read"
            what="No schema is listed."
          />
        </div>
      )}

      {inputPack.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-input-pack">
          <div className="region-head">
            <h2 id="aan-input-pack">The public input pack</h2>
            <p className="sec-ink prose">
              Every input byte this Publication was built from, addressed by digest.
            </p>
          </div>

          <KeyValueList
            columns
            entries={[
              { term: 'Input pack version', value: inputPack.value.data.inputPackVersion },
              { term: 'Digest algorithm', value: inputPack.value.data.algorithm },
              { term: 'Files', value: formatCount(inputPack.value.data.entryCount) },
              { term: 'Total size', value: formatBytes(inputPack.value.data.totalBytes) },
              {
                term: 'Input pack · SHA-256',
                value: (
                  <Identifier
                    value={inputPack.value.provenance.inputPackSha256}
                    label="Input pack hash"
                    kind="proof"
                  />
                ),
              },
              {
                term: 'Capture attempt',
                value: inputPack.value.data.attemptId,
                developerOnly: true,
              },
            ]}
          />

          <details className="disclosure">
            <summary>Every file in the pack</summary>
            <div className="disclosure-body">
              <table className="aan-table">
                <caption>Each input file, its digest, its size and where to download it.</caption>
                <thead>
                  <tr>
                    <th scope="col">Path</th>
                    <th scope="col">Bytes</th>
                    <th scope="col">SHA-256</th>
                    <th scope="col">Download</th>
                  </tr>
                </thead>
                <tbody>
                  {inputPack.value.data.files.map((file) => (
                    <tr key={file.path}>
                      <th scope="row">{file.path}</th>
                      <td>{formatCount(file.bytes)}</td>
                      <td>
                        <Identifier value={file.sha256} label={file.path + ' hash'} kind="proof" />
                      </td>
                      <td>
                        <a className="mono" data-interface="true" href={file.url}>
                          <span aria-hidden="true">{file.url}</span>
                          <span className="sr-only">{'Open ' + file.path}</span>
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={inputPack}
            heading="Input pack not read"
            what="No input file is listed."
          />
        </div>
      )}

      <section className="region" aria-labelledby="aan-verify">
        <div className="region-head">
          <h2 id="aan-verify">Verify the signature under a key you already hold</h2>
        </div>

        {selection.state === 'ok' && schemas.state === 'ok' ? (
          <PublicationBoundary selection={selection.value} evidence={schemas.value.evidence} />
        ) : null}

        <p className="sec-ink prose">{INTEGRITY_LANGUAGE.trustAnchor}</p>

        <div className="proof-block">
          <p className="prose">{INTEGRITY_LANGUAGE.proves}</p>
          <p className="prose">{INTEGRITY_LANGUAGE.doesNotProve}</p>
          <p className="sec-ink prose" style={{ fontSize: '13.5px' }}>
            {INTEGRITY_LANGUAGE.serverSide}
          </p>
        </div>

        {OFFLINE_VERIFICATION_COMMANDS.map((entry) => (
          <div className="proof-block" key={entry.label}>
            <span className="cap">{entry.label}</span>
            <pre className="cmd">{entry.command}</pre>
          </div>
        ))}
      </section>

      <section className="region" aria-labelledby="aan-recompute">
        <div className="region-head">
          <h2 id="aan-recompute">Recompute it in a clean room</h2>
        </div>

        <ol className="limits">
          <li>
            <span className="cap">1 · Take the inputs, not the outputs</span>
            <span>Download the input pack and check every file against its digest.</span>
          </li>
          <li>
            <span className="cap">2 · Pin the Method release</span>
            <span>Check out the source commit, lockfiles and runtime named on the Method surface.</span>
          </li>
          <li>
            <span className="cap">3 · Run it with no network</span>
            <span>The recompute reads the input pack and nothing else.</span>
          </li>
          <li>
            <span className="cap">4 · Compare identifiers, not screenshots</span>
            <span>The Publication identifier is the digest of the canonical core manifest.</span>
          </li>
        </ol>

        <div className="proof-block">
          <p className="prose">{RECOMPUTE_MEANING.proves}</p>
          <p className="prose">{RECOMPUTE_MEANING.doesNotProve}</p>
        </div>

        <p className="cap" style={{ marginTop: '12px' }}>
          <a href={href('/method', context)}>The Method release to pin</a>
          {' · '}
          <a href={href('/coverage', context)}>What the capture could see</a>
        </p>
      </section>
    </PageShell>
  );
}
