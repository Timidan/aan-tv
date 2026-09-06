import type { PageContext } from '@/lib/api/page-context.ts';

/**
 * Universal search, as a plain GET form.
 *
 * A query is an address a reader can share, and the back button undoes it.
 * The pin and the projection travel as hidden inputs, so searching never moves
 * a reader from a pinned Publication to whichever one is current. What it
 * matches is stated on the label rather than implied: exact names and
 * identifiers and whole block numbers, inside the selected Publication only.
 */
export const SEARCH_SCOPE_SENTENCE =
  'Exact agent or program names and identifiers, event and interaction identifiers, and block numbers, inside this Publication only.';

export function SearchForm({
  context,
  query = '',
  id = 'aan-search',
  compact = false,
}: {
  readonly context: Pick<PageContext, 'pin' | 'audience'>;
  readonly query?: string;
  readonly id?: string;
  /** The landing's form: one line, the scope spoken rather than printed. */
  readonly compact?: boolean;
}) {
  return (
    <form className="lookup search-form" method="get" action="/search" role="search">
      {context.pin === undefined
        ? null
        : <input type="hidden" name="publication" value={context.pin} />}
      {context.audience === 'developer'
        ? <input type="hidden" name="view" value="developer" />
        : null}
      <label className={compact ? 'sr-only' : 'cap'} htmlFor={id}>
        {compact ? 'Search this Publication. ' + SEARCH_SCOPE_SENTENCE : 'Search this Publication'}
      </label>
      <span className="lookup-row">
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={query}
          maxLength={128}
          autoComplete="off"
          spellCheck={false}
          placeholder="name, identifier or block"
          required
        />
        <button className="btn" type="submit">Search</button>
      </span>
      {compact ? null : <p className="cap">{SEARCH_SCOPE_SENTENCE}</p>}
    </form>
  );
}
