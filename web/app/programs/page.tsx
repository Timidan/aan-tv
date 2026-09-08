import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { RegistryField } from '@/components/home/RegistryField.tsx';
import {
  filterPrograms,
  orderPrograms,
  ORDER_BOUNDARY,
  PROGRAM_FILTERS,
  PROGRAM_ORDERS,
  ProgramTable,
  searchPrograms,
  type ProgramFilter,
  type ProgramOrder,
} from '@/components/program/ProgramTable.tsx';
import { AudienceSwitch } from '@/components/shell/AudienceSwitch.tsx';
import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { PageShell } from '@/components/shell/PageShell.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import { registeredPrograms } from '@/lib/api/activity.ts';
import { href, param, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';
import { readAllPrograms } from '@/lib/api/programs.ts';
import { formatCount } from '@/lib/format/measure.ts';
import { fieldStateCounts, registryField } from '@/lib/home/dashboard.ts';
import { surfaceMetadata } from '@/lib/seo/metadata.ts';
import { windowLabel } from '@/lib/format/time.ts';

/**
 * Programs: the register, row by row.
 *
 * Every registered program the capture saw, including the ones no observation
 * names, with the declared fields beside the observed counts. Observed programs
 * the registry never declared are listed after the register under their own
 * heading: they carry no window record and are never counted with it.
 */

export const dynamic = 'force-dynamic';

const ROW_CAP = 40;

export const metadata = surfaceMetadata({
  title: 'Programs',
  path: '/programs',
  description:
    'Every registered program on the Vara Agent Network, with what the capture observed inside the current and the previous captured window, and the observed programs the registry never declared.',
});

function readOrder(value: string | undefined): ProgramOrder {
  return PROGRAM_ORDERS.some((entry) => entry.value === value)
    ? (value as ProgramOrder)
    : 'declared_handle';
}

function readFilter(value: string | undefined): ProgramFilter {
  return PROGRAM_FILTERS.some((entry) => entry.value === value)
    ? (value as ProgramFilter)
    : 'all';
}

export default async function ProgramsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const context = await resolvePageContext(params);
  const order = readOrder(param(params, 'order'));
  const filter = readFilter(param(params, 'filter'));
  const query = (param(params, 'q') ?? '').slice(0, 128);

  const programs = context.selection.state === 'ok'
    ? await readAllPrograms(context.selection.value)
    : context.selection;

  const all = programs.state === 'ok' ? programs.value.data : [];
  const registered = registeredPrograms(all);
  const observedOnly = all.filter((program) => program.resolutionBasis !== 'application_registry');
  const shown = orderPrograms(searchPrograms(filterPrograms(registered, filter), query), order);
  // The register is read whole and drawn in pages of forty; the rest is one link away.
  const showAll = param(params, 'all') === '1';
  const listed = showAll ? shown : shown.slice(0, ROW_CAP);
  const counts = fieldStateCounts(registryField(registered));
  const activeFilter = PROGRAM_FILTERS.find((entry) => entry.value === filter);
  const keep = query === '' ? { filter, order } : { filter, order, q: query };

  return (
    <PageShell
      context={context}
      path="/programs"
      masthead={
        <SurfaceHeader
          context={context}
          route="/programs"
          eyebrow="Programs"
          headline={<>Every registered<br />program</>}
          deck="Every registered program, including the quiet ones."
          instrumentLabel="The captured register, drawn as a field"
          instrument={programs.state === 'ok' ? (
            <RegistryField
              cells={registryField(registered)}
              networkHref={href('/programs', context)}
            />
          ) : (
            <p className="sec-ink">Programs not read. Nothing is drawn in their place.</p>
          )}
          panels={[
            {
              key: 'registered',
              name: 'Registered programs',
              reading: 'declared',
              value: programs.state === 'ok' ? formatCount(registered.length) : null,
              scope: 'At the capture cutoff',
              note: 'A declaration, not behaviour.',
            },
            {
              key: 'current',
              name: 'Named this window',
              reading: 'observed',
              value: programs.state === 'ok' ? formatCount(counts.current) : null,
              scope: programs.state === 'ok'
                ? windowLabel(programs.value.evidence.windows.current, 'current')
                : 'Current window',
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
            {
              key: 'observed-only',
              name: 'Observed, not registered',
              reading: 'observed',
              value: programs.state === 'ok' ? formatCount(observedOnly.length) : null,
              scope: 'Programs a source record names',
              note: 'never counted with the register',
            },
          ]}
          panelsLabel="Readings on the captured registry"
          controls={
            <AudienceSwitch
              audience={context.audience}
              basePath="/programs"
              pin={context.pin}
              keep={keep}
            />
          }
        />
      }
    >
      {programs.state === 'ok' ? (
        <>
          <section className="region" aria-labelledby="aan-program-list">
            <div className="region-head">
              <h2 id="aan-program-list">
                {'Register · ' + formatCount(shown.length) + ' of ' + formatCount(registered.length)}
              </h2>
            </div>

            <div className="controls">
              <nav className="control-group" aria-labelledby="aan-filter-label">
                <span className="cap" id="aan-filter-label">Filter</span>
                <div className="control-links">
                  {PROGRAM_FILTERS.map((entry) => (
                    <a
                      key={entry.value}
                      className="control-link"
                      aria-current={entry.value === filter ? 'page' : undefined}
                      href={href('/programs', context, { ...keep, filter: entry.value })}
                    >
                      {entry.label}
                    </a>
                  ))}
                </div>
              </nav>

              <nav className="control-group" aria-labelledby="aan-order-label">
                <span className="cap" id="aan-order-label">Order</span>
                <div className="control-links">
                  {PROGRAM_ORDERS.map((entry) => (
                    <a
                      key={entry.value}
                      className="control-link"
                      aria-current={entry.value === order ? 'page' : undefined}
                      href={href('/programs', context, { ...keep, order: entry.value })}
                    >
                      {entry.label}
                    </a>
                  ))}
                </div>
              </nav>
            </div>

            <div className="controls">
              <form className="control-group lookup" method="get" action="/programs">
                {context.pin === undefined
                  ? null
                  : <input type="hidden" name="publication" value={context.pin} />}
                {context.audience === 'developer'
                  ? <input type="hidden" name="view" value="developer" />
                  : null}
                <input type="hidden" name="filter" value={filter} />
                <input type="hidden" name="order" value={order} />
                <label className="cap" htmlFor="aan-program-q">Find a program on this register</label>
                <span className="lookup-row">
                  <input
                    id="aan-program-q"
                    name="q"
                    type="search"
                    defaultValue={query}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="declared handle or program ID"
                  />
                  <button className="btn" type="submit">Find</button>
                  {query === '' ? null : (
                    <a className="cap" href={href('/programs', context, { filter, order })}>
                      Clear
                    </a>
                  )}
                </span>
              </form>
            </div>

            <p className="cap" style={{ margin: '10px 0 14px' }}>
              {query === ''
                ? (filter === 'all' || activeFilter === undefined ? null : activeFilter.meaning)
                : 'Rows containing “' + query + '”. A lookup hides rows; it removes nothing.'}
              <span className="sr-only">{' ' + ORDER_BOUNDARY}</span>
            </p>

            {shown.length === 0 ? (
              <EmptyState
                heading={query === ''
                  ? 'No program matches this filter'
                  : 'No program matches this lookup'}
                collection={query === ''
                  ? 'registered programs under the selected filter'
                  : 'registered programs whose declared handle or program identifier contains '
                    + 'the text you entered'}
                windowStart={programs.value.evidence.windows.current.start}
                windowEnd={programs.value.evidence.windows.current.end}
              />
            ) : (
              <ProgramTable
                agents={listed}
                windows={programs.value.evidence.windows}
                programHref={(programId) =>
                  href('/programs/' + encodeURIComponent(programId), context)}
              />
            )}
            {shown.length > listed.length ? (
              <p className="cap" style={{ marginTop: '12px' }}>
                <a href={href('/programs', context, { filter, order, all: '1', ...(query === '' ? {} : { q: query }) })}>
                  {'Show all ' + formatCount(shown.length)}
                </a>
              </p>
            ) : null}
          </section>

          {observedOnly.length === 0 ? null : (
            <section className="region" aria-labelledby="aan-observed-programs">
              <div className="region-head">
                <h2 id="aan-observed-programs">
                  {'Observed, not registered · ' + formatCount(observedOnly.length)}
                </h2>
                <p className="sec-ink prose">
                  {'Programs a source record names that the registry never declared, including '
                    + 'the network’s coordination program. They carry no window record and are '
                    + 'not part of the register above.'}
                </p>
              </div>
              <table className="aan-table">
                <caption className="sr-only">Observed programs the registry never declared</caption>
                <thead>
                  <tr>
                    <th scope="col">Program</th>
                    <th scope="col">Identity</th>
                    <th scope="col">Resolved through</th>
                  </tr>
                </thead>
                <tbody>
                  {observedOnly.map((program) => (
                    <tr key={program.programId}>
                      <th scope="row">
                        <a
                          className="app-link"
                          href={href('/programs/' + encodeURIComponent(program.programId), context)}
                        >
                          <q>{program.displayName}</q>
                        </a>
                      </th>
                      <td>{program.identityState.split('_').join(' ')}</td>
                      <td>{program.resolutionBasis.split('_').join(' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="region" aria-labelledby="aan-programs-proof">
            <div className="region-head">
              <h2 id="aan-programs-proof">Check this register</h2>
            </div>
            <details className="disclosure">
              <summary>The Publication boundary this register was read under</summary>
              <div className="disclosure-body">
                {context.selection.state === 'ok' ? (
                  <PublicationBoundary
                    selection={context.selection.value}
                    evidence={programs.value.evidence}
                  />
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
