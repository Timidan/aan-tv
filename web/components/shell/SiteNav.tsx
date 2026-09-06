import { domId } from '@/lib/accessibility/ids.ts';

/**
 * The surfaces this deployment serves.
 *
 * Every entry carries the current pin and projection, so moving between
 * surfaces keeps a reader inside the same Publication rather than quietly
 * moving them to whatever is current now.
 *
 * An entry is marked two different ways, because they are two different claims.
 * `current` means this link points at the page a reader is on, and only that
 * carries `aria-current="page"`. `section` means this link points at the parent
 * surface a reader reached the current page from — an agent dossier sits under
 * Network, an interaction under Tape — and it is shown as a section cue. Naming
 * a parent as the current page would tell a screen reader the reader is
 * somewhere they are not.
 *
 * The list draws whatever entries it is given, in two rows: the primary
 * sections, then everything else under `Evidence and method`. A caller that
 * passes primary entries only gets one row, and the second row is not drawn at
 * all rather than drawn empty.
 */

export type NavEntry = {
  readonly href: string;
  readonly label: string;
  readonly current: boolean;
  readonly section: boolean;
};

/** The four primary sections, in the order the plan names them. */
export const PRIMARY_PATHS: readonly { readonly path: string; readonly label: string }[] = [
  { path: '/', label: 'Home' },
  { path: '/agents', label: 'Agents' },
  { path: '/interactions', label: 'Interactions' },
  { path: '/programs', label: 'Programs' },
  { path: '/network', label: 'Network' },
];

/** The evidence and method surfaces, reachable from every page but not the top row. */
export const SECONDARY_PATHS: readonly { readonly path: string; readonly label: string }[] = [
  { path: '/editions', label: 'Editions' },
  { path: '/method', label: 'Method' },
  { path: '/coverage', label: 'Coverage' },
  { path: '/status', label: 'Status' },
  { path: '/corrections', label: 'Corrections' },
  { path: '/dispute', label: 'Dispute' },
  { path: '/developers', label: 'Developers' },
];

/** Every fixed surface this deployment serves, primary first. */
export const NAV_PATHS: readonly { readonly path: string; readonly label: string }[] = [
  ...PRIMARY_PATHS,
  ...SECONDARY_PATHS,
];

export function SiteNav({
  entries,
  labelId = domId('site-nav'),
  label = 'Surfaces',
}: {
  readonly entries: readonly NavEntry[];
  readonly labelId?: string;
  readonly label?: string;
}) {
  const primary = new Set(PRIMARY_PATHS.map((entry) => entry.label));
  const sections = entries.filter((entry) => primary.has(entry.label));
  const more = entries.filter((entry) => !primary.has(entry.label));
  return (
    <nav className="site-nav" aria-labelledby={labelId}>
      <span className="cap" id={labelId}>
        {label}
      </span>
      <ul>
        {sections.map((entry) => (
          <li key={entry.href}>
            <a
              href={entry.href}
              aria-current={entry.current ? 'page' : undefined}
              data-current={entry.current ? 'page' : entry.section ? 'section' : undefined}
            >
              {entry.label}
            </a>
          </li>
        ))}
      </ul>
      {more.length === 0 ? null : (
        <ul className="site-nav-more" aria-label="Evidence and method">
          {more.map((entry) => (
            <li key={entry.href}>
              <a
                href={entry.href}
                aria-current={entry.current ? 'page' : undefined}
                data-current={entry.current ? 'page' : entry.section ? 'section' : undefined}
              >
                {entry.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
