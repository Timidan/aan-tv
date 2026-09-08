import { StateBlock } from '@/components/states/StateBlock.tsx';

/**
 * A read did not complete.
 *
 * Counts are withheld. A source or transport problem is never converted into a
 * zero, and completing the read is the only path to a value.
 */
export function ErrorState({
  heading = 'Read did not complete',
}: {
  readonly heading?: string;
}) {
  return (
    <StateBlock
      heading={heading}
      tone="withheld"
      marker={<p className="withheld">Counts withheld</p>}
    >
      <p>
        {'The read did not complete, so no window counts can be shown. '}
        {'A failure is never converted into zero.'}
        {' Completing the read is the only path to a value.'}
      </p>
      <p className="cap">No window · no hash · no claim</p>
    </StateBlock>
  );
}
