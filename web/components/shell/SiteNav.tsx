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
 */

export type NavEntry = {
  readonly href: string;
  readonly label: string;
  readonly current: boolean;
  readonly section: boolean;
};

export const NAV_PATHS: readonly { readonly path: string; readonly label: string }[] = [
  { path: '/', label: 'Home' },
  { path: '/tape', label: 'Tape' },
  { path: '/network', label: 'Network' },
  { path: '/editions', label: 'Editions' },
  { path: '/method', label: 'Method' },
  { path: '/coverage', label: 'Coverage' },
  { path: '/status', label: 'Status' },
  { path: '/corrections', label: 'Corrections' },
  { path: '/dispute', label: 'Dispute' },
  { path: '/developers', label: 'Developers' },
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
  return (
    <nav className="site-nav" aria-labelledby={labelId}>
      <span className="cap" id={labelId}>
        {label}
      </span>
      <ul>
        {entries.map((entry) => (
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
    </nav>
  );
}
