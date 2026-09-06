import { Identifier } from '@/components/evidence/Identifier.tsx';
import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { SearchForm, SEARCH_SCOPE_SENTENCE } from '@/components/explorer/SearchForm.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readEvidence } from '@/lib/api/read.ts';
import {
  MATCH_BASIS_TEXT,
  parseSearchResponse,
  searchResultPath,
  SEARCH_RESULT_TEXT,
  SEARCH_RESULT_TYPES,
} from '@/lib/api/search.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';

/**
 * Search results.
 *
 * Typed rows, never a redirect: a reader sees what matched and on what basis,
 * and chooses. A query that matches nothing is a complete answer about this
 * Publication, and it says so rather than suggesting something else.
 */

export const dynamic = 'force-dynamic';

export const metadata = surfaceMetadata({
  title: 'Search',
  path: '/search',
  description:
    'Find an agent, a program, an event or an interaction in the selected Publication by exact name, identifier or block number.',
});

export default async function SearchPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const query = (param(params, 'q') ?? '').trim().slice(0, 128);

  const result = query === '' || context.selection.state !== 'ok'
    ? null
    : await readEvidence('searchPublication', context.selection.value, parseSearchResponse, {
      query: { q: query },
    });

  const items = result?.state === 'ok' ? result.value.data.items : [];
  const link = (path: string) => href(path, context);

  return (
    <PageShell
      context={context}
      path="/search"
      masthead={
        <SurfaceHeader
          context={context}
          route="/search"
          eyebrow="Search"
          headline={query === '' ? <>Find a record</> : <>Results for<br />“{query}”</>}
          deck={SEARCH_SCOPE_SENTENCE}
          instrumentLabel="The search form, and the kinds of record it can find"
          instrument={(
            <>
              <SearchForm context={context} query={query} />
              <ul className="chips" aria-label="Kinds of record a search can return">
                {SEARCH_RESULT_TYPES.filter((kind) => kind !== 'trace').map((kind) => (
                  <li className="chip" key={kind}><span>{SEARCH_RESULT_TEXT[kind]}</span></li>
                ))}
              </ul>
            </>
          )}
          panels={[
            {
              key: 'matches',
              name: 'Matches',
              reading: 'observed',
              value: result === null
                ? (query === '' ? 'no query' : null)
                : result.state === 'ok'
                  ? formatCount(items.length) + (result.value.data.truncated ? '+' : '')
                  : null,
              scope: 'Inside the selected Publication',
              note: result?.state === 'ok' && result.value.data.truncated
                ? 'more matched than the interface returns; narrow the query'
                : 'exact matches only',
            },
          ]}
          panelsLabel="Search readings"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/search"
              pin={context.pin}
              keep={query === '' ? {} : { q: query }}
            />
          }
        />
      }
    >
      {result === null ? (
        <section className="region" aria-label="No query">
          <p className="sec-ink prose">
            {query === ''
              ? 'Type an exact name, an identifier or a block number above.'
              : 'No Publication is selected, so nothing was searched.'}
          </p>
        </section>
      ) : result.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-search-results">
          <div className="region-head">
            <h2 id="aan-search-results">
              {items.length === 0
                ? 'Nothing in this Publication matches'
                : formatCount(items.length) + (items.length === 1 ? ' match' : ' matches')}
            </h2>
            {items.length === 0 ? (
              <p className="sec-ink prose">
                {'Search matches exact names, identifiers and block numbers only. A partial name '
                  + 'or a record outside this Publication does not match, and nothing is guessed.'}
              </p>
            ) : null}
          </div>
          {items.length === 0 ? null : (
            <table className="aan-table">
              <caption className="sr-only">Search results, in the order the interface listed them</caption>
              <thead>
                <tr>
                  <th scope="col">Record</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Matched on</th>
                  <th scope="col">Identifier</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.resultType + ':' + item.id} data-result-type={item.resultType}>
                    <th scope="row">
                      <a className="app-link" href={link(searchResultPath(item))}>
                        {item.label}
                      </a>
                    </th>
                    <td>
                      {SEARCH_RESULT_TEXT[item.resultType]
                        + (item.eventKind === null ? '' : ' · ' + item.eventKind.split('_').join(' '))}
                    </td>
                    <td>{MATCH_BASIS_TEXT[item.matchBasis] ?? item.matchBasis}</td>
                    <td className="mono">
                      <Identifier value={item.id} label={SEARCH_RESULT_TEXT[item.resultType] + ' identifier'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : (
        <div className="region">
          <EvidenceUnavailable
            result={result}
            heading="Search not read"
            what="No result is shown."
          />
        </div>
      )}

      {result?.state === 'ok' && context.selection.state === 'ok' ? (
        <section className="region" aria-labelledby="aan-search-proof">
          <div className="region-head">
            <h2 id="aan-search-proof">Check this record</h2>
          </div>
          <details className="disclosure">
            <summary>The Publication this search ran inside</summary>
            <div className="disclosure-body">
              <PublicationBoundary
                selection={context.selection.value}
                evidence={result.value.evidence}
              />
            </div>
          </details>
        </section>
      ) : null}
    </PageShell>
  );
}
