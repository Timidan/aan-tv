import type { ReactNode } from 'react';

import { SiteNav, NAV_PATHS } from '@/components/shell/SiteNav.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { href, type PageContext } from '@/lib/api/page-context.ts';

/**
 * The frame every surface renders inside.
 *
 * It sets the audience projection on a container rather than on `body`, so a
 * route chooses its projection from the request and is still server-rendered
 * whole with nothing flashing into place. It also builds the navigation, which
 * carries the pinned Publication and the projection across every link: moving
 * between surfaces must never move a reader from a pinned Publication to
 * whatever happens to be current.
 *
 * A surface states its own path and, when it is not itself a navigation entry,
 * the parent surface it sits under. An agent dossier is not the Network page,
 * so it marks Network as its section and marks no entry as the current page.
 *
 * The shell is also the only place that knows the concrete path being read, so
 * it is where a pinned reading offers the way back to the current one. A
 * shared pinned link is otherwise identical to the live page.
 *
 * The surface list is drawn twice: once above the masthead, where it sits at
 * the same height on all thirteen routes, and once after the body. It used to
 * sit between the masthead and the content, which put it at a different height
 * on every route and left a reader who had scrolled past it with no way on for
 * up to twenty phone screens.
 */
export function PageShell({
  context,
  path,
  section,
  masthead,
  children,
}: {
  readonly context: PageContext;
  /** This surface's own path. Marks a navigation entry current on exact match. */
  readonly path: string;
  /**
   * The navigation entry this surface sits under, for surfaces that are not
   * navigation entries themselves. Shown as a section cue, never as the page.
   */
  readonly section?: string;
  readonly masthead: ReactNode;
  readonly children: ReactNode;
}) {
  const entries = NAV_PATHS.map((entry) => ({
    href: href(entry.path, context),
    label: entry.label,
    current: entry.path === path,
    section: entry.path !== path && entry.path === section,
  }));

  const pinned = context.selection.state === 'ok' && context.selection.value.pinned;

  return (
    <div data-audience={context.audience}>
      <SiteNav entries={entries} />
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
      <SiteNav
        entries={entries}
        labelId={domId('site-nav-end')}
        label="Surfaces after content"
      />
    </div>
  );
}
