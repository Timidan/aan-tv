import type { ReactNode } from 'react';

import { PublicationBoundary } from '@/components/evidence/PublicationBoundary.tsx';
import { SiteFooter } from '@/components/shell/SiteFooter.tsx';
import { SiteNav, PRIMARY_PATHS, SECONDARY_PATHS } from '@/components/shell/SiteNav.tsx';
import type { EvidenceClock } from '@/lib/api/model.ts';
import { href, type PageContext } from '@/lib/api/page-context.ts';

/**
 * The frame every surface renders inside: the five sections above, the
 * masthead, the body, the Publication boundary the body was read under, and
 * a footer that carries the evidence and method surfaces. Every link keeps the
 * pinned Publication and the projection.
 */
export function PageShell({
  context,
  path,
  section,
  masthead,
  evidence = null,
  dispute,
  children,
}: {
  readonly context: PageContext;
  /** This surface's own path. Marks a navigation entry current on exact match. */
  readonly path: string;
  /** The navigation entry this surface sits under, when it is not one itself. */
  readonly section?: string;
  readonly masthead: ReactNode;
  /** The evidence boundary this surface was read under; drawn once, after the body. */
  readonly evidence?: EvidenceClock | null;
  /** The record this page is about, for a dispute that arrives with it already named. */
  readonly dispute?: { readonly kind: string; readonly target: string };
  readonly children: ReactNode;
}) {
  const entries = PRIMARY_PATHS.map((item) => ({
    href: href(item.path, context),
    label: item.label,
    current: item.path === path,
    section: item.path !== path && item.path === section,
  }));
  const pinned = context.selection.state === 'ok' && context.selection.value.pinned;

  return (
    <div data-audience={context.audience}>
      <SiteNav entries={entries} label="Sections" />
      {masthead}
      {pinned ? (
        <p className="pinned-bar cap">
          {'Pinned reading. Every figure below comes from the Publication in the address, '
            + 'not from whichever one is current.'}
          {' '}
          <a
            data-drops-pin="true"
            href={href(path, { pin: undefined, audience: context.audience })}
          >
            Read the current Publication
          </a>
        </p>
      ) : null}
      <main id="main">{children}</main>
      {evidence !== null && context.selection.state === 'ok' ? (
        <section className="region" aria-label="Check this record">
          <details className="disclosure">
            <summary>The Publication this page was read under</summary>
            <div className="disclosure-body">
              <PublicationBoundary selection={context.selection.value} evidence={evidence} />
            </div>
          </details>
          {dispute === undefined ? null : (
            <p className="cap" style={{ marginTop: '12px' }}>
              <a href={href('/dispute', context, { kind: dispute.kind, target: dispute.target })}>
                Dispute this record
              </a>
            </p>
          )}
        </section>
      ) : null}
      <SiteFooter
        entries={SECONDARY_PATHS.map((item) => ({
          href: href(item.path, context),
          label: item.label,
          current: item.path === path,
          section: item.path !== path && item.path === section,
        }))}
      />
    </div>
  );
}
