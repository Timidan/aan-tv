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
 */
export function AudienceSwitch({
  audience,
  basePath,
  pin,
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
  readonly labelId?: string;
}) {
  const options: readonly { value: AudienceKind; label: string }[] = [
    { value: 'normal_user', label: 'Normal user' },
    { value: 'developer', label: 'Developer' },
  ];

  return (
    <nav className="control-group" aria-labelledby={labelId}>
      <span className="cap" id={labelId}>
        Audience
      </span>
      <div className="control-links">
        {options.map((option) => {
          const selected = option.value === audience;
          const query = new URLSearchParams();
          if (pin !== undefined) query.set('publication', pin);
          query.set('view', option.value === 'developer' ? 'developer' : 'normal');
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
      <p className="cap" style={{ maxWidth: '34ch', lineHeight: 1.6 }}>
        Both audiences receive the same claims. Only projection density changes.
      </p>
    </nav>
  );
}
