import { StateBlock } from '@/components/states/StateBlock.tsx';

/**
 * Measured zero.
 *
 * The source responded, the window is exact, and nothing was observed inside it.
 * This is a result. It is visibly different from a read that did not complete,
 * and the sentence says so, because a quiet network is the honest default for
 * this product.
 */
export function QuietState({
  windowStart,
  windowEnd,
  what = 'queued-message observations',
  heading = 'Quiet, healthy',
}: {
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly what?: string;
  readonly heading?: string;
}) {
  return (
    <StateBlock heading={heading}>
      <p className="quiet-zero">0</p>
      <p>
        <strong>Measured in this window.</strong>
        {' The source responded, the window is exact, and no ' + what
          + ' were observed inside it.'}
      </p>
      <p>
        Zero is measured only for this window. It does not describe activity outside it, and it is
        not a claim of all-time inactivity.
      </p>
      <p className="cap">
        <time dateTime={windowStart}>{windowStart}</time>
        {' → '}
        <time dateTime={windowEnd}>{windowEnd}</time>
        {' (half-open)'}
      </p>
    </StateBlock>
  );
}
