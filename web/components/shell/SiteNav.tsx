import { domId } from '@/lib/accessibility/ids.ts';

/**
 * The surfaces this deployment serves.
 *
 * Every entry carries the current pin and projection, so moving between
 * surfaces keeps a reader inside the same Publication rather than quietly
 * moving them to whatever is current now.
 */

export type NavEntry = {
  readonly href: string;
  readonly label: string;
  readonly current: boolean;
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
}: {
  readonly entries: readonly NavEntry[];
  readonly labelId?: string;
}) {
  return (
    <nav className="site-nav" aria-labelledby={labelId}>
      <span className="cap" id={labelId}>
        Surfaces
      </span>
      <ul>
        {entries.map((entry) => (
          <li key={entry.href}>
            <a href={entry.href} aria-current={entry.current ? 'page' : undefined}>
              {entry.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
