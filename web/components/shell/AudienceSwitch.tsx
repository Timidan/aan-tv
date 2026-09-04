import { domId } from '@/lib/accessibility/ids.ts';
import { audienceFromQuery, type AudienceKind } from '@/lib/explanation/model.ts';

export { audienceFromQuery };

/**
 * Normal-user and developer projections.
 *
 * Implemented as links, so the choice survives a page load, is shareable, and
 * works with no client script at all. Both projections carry the same claims in
 * the same order: the control changes density, never content.
 *
 * They are links and are announced as links. A tab would promise a reader a
 * panel that swaps inside this document under arrow-key control, and choosing a
 * projection loads a new page instead. The active one carries
 * `aria-current="page"`, which is what it actually is.
 *
 * The control states no promise about itself. That both projections carry the
 * same claims is a property of the pages, proved by the surface tests and
 * stated once on Method, not a sentence repeated in the frame of all thirteen
 * surfaces.
 *
 * A surface that holds its own reading position — a Tape or Editions cursor, a
 * Network filter and order — passes it as `keep`, and the switch carries it
 * across. Changing projection is a density choice, so it must not also return a
 * reader to the first page or to the unfiltered list they did not ask for.
 */
export function AudienceSwitch({
  audience,
  basePath,
  pin,
  keep = {},
  labelId = domId('audience'),
}: {
  readonly audience: AudienceKind;
  /** Path this control links back to, without a query string. */
  readonly basePath: string;
  /**
   * The pinned Publication, carried across the switch. Changing projection must
   * not move a reader from a pinned Publication to whatever is current.
   */
  readonly pin?: string | undefined;
  /**
   * Route-specific reading position carried across the switch: a cursor, a
   * filter, an order. Entries with no value are left off the link.
   */
  readonly keep?: Readonly<Record<string, string | undefined>>;
  readonly labelId?: string;
}) {
  const options: readonly { value: AudienceKind; label: string }[] = [
    { value: 'normal_user', label: 'Normal user' },
    { value: 'developer', label: 'Developer' },
  ];

  return (
    <nav className="control-group audience-switch" aria-labelledby={labelId}>
      <span className="cap" id={labelId}>
        Audience
      </span>
      <div className="control-links">
        {options.map((option) => {
          const selected = option.value === audience;
          const query = new URLSearchParams();
          if (pin !== undefined) query.set('publication', pin);
          query.set('view', option.value === 'developer' ? 'developer' : 'normal');
          for (const [name, value] of Object.entries(keep)) {
            if (value !== undefined && value !== '') query.set(name, value);
          }
          return (
            <a
              key={option.value}
              className="control-link"
              aria-current={selected ? 'page' : undefined}
              href={basePath + '?' + query.toString()}
            >
              {option.label}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
