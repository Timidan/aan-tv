import { StateBlock } from '@/components/states/StateBlock.tsx';

/**
 * A verified collection with no entries in the selected window.
 *
 * Same family as measured zero, and deliberately not the same as a read that
 * did not complete: the Publication verified, the window is exact, and the list
 * is empty inside it.
 */
export function EmptyState({
  heading = 'Nothing in this window',
  collection = 'observations',
  windowStart,
  windowEnd,
}: {
  readonly heading?: string;
  readonly collection?: string;
  readonly windowStart?: string;
  readonly windowEnd?: string;
}) {
  return (
    <StateBlock heading={heading}>
      <p>
        {'This Publication verified and contains no ' + collection
          + ' inside the selected window. The list is empty because nothing was observed, '
          + 'not because a read failed.'}
      </p>
      {windowStart !== undefined && windowEnd !== undefined ? (
        <p className="cap">
          <time dateTime={windowStart}>{windowStart}</time>
          {' → '}
          <time dateTime={windowEnd}>{windowEnd}</time>
          {' (half-open)'}
        </p>
      ) : null}
    </StateBlock>
  );
}
