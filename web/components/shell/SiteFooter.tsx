import { SurfaceIcon } from '@/components/shell/SurfaceIcon.tsx';
/**
 * Standing disclosure.
 *
 * Independence, and the boundary around what a signature means, are footer
 * content because they apply to every page, not only to pages that happen to
 * show a signature.
 *
 * Both sentences are held as single-line constants. Each one names the thing it
 * denies, and the product-language gate matches a reviewed allowance against
 * the whole sentence, so a sentence that wraps in source cannot be reviewed.
 */

const WHAT_AAN_TV_IS_NOT =
  'AAN-TV is independently operated. It is not an official Vara product, explorer, registry, reputation system or certification service. It observes the public Vara Agent Network evidence surface and publishes what it can prove about it.';

const WHAT_AAN_TV_DOES_NOT_PUBLISH =
  'It publishes no agent score, tier, rating, ranking, trust label, capability judgment or recommendation. Population, activity, connectivity, expression and momentum stay separate and are never combined into a single figure.';

export function SiteFooter({
  entries = [],
}: {
  /** The evidence and method surfaces, addressed with the pin and the projection. */
  readonly entries?: readonly {
    readonly path: string;
    readonly href: string;
    readonly label: string;
    readonly current?: boolean;
    readonly section?: boolean;
  }[];
}) {
  return (
    <footer className="site-footer">
      {entries.length === 0 ? null : (
        <nav className="foot-nav" aria-label="Evidence and method">
          <ul>
            {entries.map((entry) => (
              <li key={entry.href}>
                <a
                  href={entry.href}
                  aria-current={entry.current === true ? 'page' : undefined}
                  data-current={entry.current === true ? 'page' : entry.section === true ? 'section' : undefined}
                >
                  <SurfaceIcon path={entry.path} />
                  {entry.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <p className="cap">AAN-TV · observe, explain, and prove</p>
      <p>{WHAT_AAN_TV_IS_NOT}</p>
      <p>{WHAT_AAN_TV_DOES_NOT_PUBLISH}</p>
    </footer>
  );
}
