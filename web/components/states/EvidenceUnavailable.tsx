import { UnavailableState } from '@/components/states/UnavailableState.tsx';
import { WithheldState } from '@/components/states/WithheldState.tsx';
import type { Unavailable } from '@/lib/api/result.ts';

/**
 * The one place a surface turns a read that produced nothing into a state.
 *
 * There are two different reasons a read produces nothing, and they are not the
 * same story:
 *
 *   withheld     the read interface reached the evidence and refused to serve
 *                it, because a verification or verified-byte check did not
 *                pass. Nothing from it is rendered at all;
 *   unavailable  the read did not produce a value for some other reason: no
 *                configuration, no answer, a rejected request, a response that
 *                did not match the contract.
 *
 * Both withhold. Only the first is a statement about integrity, and conflating
 * them would let an integrity problem read as a network problem.
 */
export function EvidenceUnavailable({
  result,
  heading,
  what,
}: {
  readonly result: Unavailable;
  readonly heading: string;
  /** What could not be read, in the product's words. */
  readonly what: string;
}) {
  if (result.reason === 'evidence_withheld') {
    return <WithheldState detail={result.detail} />;
  }
  return <UnavailableState result={result} heading={heading} what={what} />;
}
