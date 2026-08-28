import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList } from '@/components/evidence/KeyValueList.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { Masthead } from '@/components/shell/Masthead.tsx';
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
        <Masthead
          eyebrow="Developers"
          headline={<>Verify it<br />without us</>}
          deck={
            <>
              One versioned read interface, one isolated intake interface, published schemas, and a
              content-addressed input pack for every Publication. Nothing below asks you to take
              this page&rsquo;s word for anything.
            </>
          }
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
      {selection.state === 'ok' && schemas.state === 'ok' ? (
        <PublicationBoundary selection={selection.value} evidence={schemas.value.evidence} />
      ) : null}

      <section className="region" aria-labelledby="aan-openapi">
        <div className="region-head">
          <h2 id="aan-openapi">Contracts</h2>
          <p className="sec-ink prose">
            {'Two OpenAPI 3.1 documents, because there are two interfaces. Reads are public and '
              + 'immutable. Intake accepts private submissions, runs on its own base URL, and is '
              + 'never reachable from a read route.'}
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
            {'Every evidence read is pinned to one immutable Publication, either by a publication '
              + 'query parameter or by carrying the Publication identifier in the path. The live '
              + 'monitor clock has neither: it is a separate operational document, it is never '
              + 'part of a Publication, and it is the one route here that answers about now.'}
          </p>
        </div>
        <table className="graph-table">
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
      </section>

      <section className="region" aria-labelledby="aan-intake-routes">
        <div className="region-head">
          <h2 id="aan-intake-routes">Intake routes</h2>
          <p className="sec-ink prose">
            {'A separate document on a separate base URL. Submitted text, links, contact details, '
              + 'address hashes and operator notes are not in any response here. A receipt token '
              + 'is a capability: it is sent in a request body, never in a path a log would keep.'}
          </p>
        </div>
        <table className="graph-table">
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
      </section>

      {schemas.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-schemas">
          <div className="region-head">
            <h2 id="aan-schemas">Schemas</h2>
            <p className="sec-ink prose">
              {'Every schema bundled with this Publication, with its digest. A schema marked '
                + 'publication travels inside the Publication; one marked runtime describes the '
                + 'interface serving it.'}
            </p>
          </div>
          <table className="graph-table">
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
                  <td><code className="mono">{schema.url}</code></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={schemas}
            heading="Schema inventory not read"
            what="No schema is listed, because the inventory could not be read from this Publication."
          />
        </div>
      )}

      {inputPack.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-input-pack">
          <div className="region-head">
            <h2 id="aan-input-pack">The public input pack</h2>
            <p className="sec-ink prose">
              {'Every input byte this Publication was built from, addressed by digest. Download '
                + 'it, hash it yourself, and you have exactly what the Method ran on.'}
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
              <table className="graph-table">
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
                      <td><code className="mono">{file.url}</code></td>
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
            what="No input file is listed, because the input-pack inventory could not be read from this Publication."
          />
        </div>
      )}

      <section className="region" aria-labelledby="aan-verify">
        <div className="region-head">
          <h2 id="aan-verify">Verify the signature under a key you already hold</h2>
          <p className="sec-ink prose">{INTEGRITY_LANGUAGE.trustAnchor}</p>
        </div>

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
            <span>
              {'Download the input pack above and check every file against its digest. The '
                + 'recompute must start from those bytes, not from the derived artifacts.'}
            </span>
          </li>
          <li>
            <span className="cap">2 · Pin the Method release</span>
            <span>
              {'Check out the source commit and lockfile digests named on the Method surface, on '
                + 'the runtime it records. A different Method is expected to produce a different '
                + 'Publication.'}
            </span>
          </li>
          <li>
            <span className="cap">3 · Run it with no network</span>
            <span>
              {'The recompute reads the input pack and nothing else. If it reaches the network, '
                + 'it is not reproducing this Publication, it is producing a new one.'}
            </span>
          </li>
          <li>
            <span className="cap">4 · Compare identifiers, not screenshots</span>
            <span>
              {'The Publication identifier is the digest of the canonical core manifest. If it '
                + 'matches, the same inputs and the same Method produced the same bytes.'}
            </span>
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
