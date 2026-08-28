import type { ReactNode } from 'react';

import { SiteNav, NAV_PATHS } from '@/components/shell/SiteNav.tsx';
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
 */
export function PageShell({
  context,
  path,
  masthead,
  children,
}: {
  readonly context: PageContext;
  /** This surface's own path, used to mark the current navigation entry. */
  readonly path: string;
  readonly masthead: ReactNode;
  readonly children: ReactNode;
}) {
  const entries = NAV_PATHS.map((entry) => ({
    href: href(entry.path, context),
    label: entry.label,
    current: entry.path === path,
  }));

  return (
    <div data-audience={context.audience}>
      {masthead}
      <SiteNav entries={entries} />
      <main id="main">{children}</main>
    </div>
  );
}
