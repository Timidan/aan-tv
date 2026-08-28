import { StateBlock } from '@/components/states/StateBlock.tsx';
import { UNAVAILABLE_TEXT, type Unavailable } from '@/lib/api/result.ts';

/**
 * No measurement exists.
 *
 * There is nothing to report, so nothing is shown in its place: not zero, not
 * `None`, not a dimmed blank. The reason is always named.
 */
export function UnavailableState({
  result,
  heading = 'Unavailable',
  what,
}: {
  readonly result: Unavailable;
  readonly heading?: string;
  /** What could not be read, in the product's words. */
  readonly what?: string;
}) {
  const withheld = result.reason === 'evidence_withheld'
    || result.reason === 'publication_boundary_mismatch'
    || result.reason === 'contract_mismatch';

  return (
    <StateBlock
      heading={heading}
      tone={withheld ? 'withheld' : 'unknown'}
      marker={
        <p className={withheld ? 'withheld' : 'mono sec-ink'}>
          {withheld ? 'Evidence withheld' : 'Unavailable'}
        </p>
      }
    >
      {what === undefined ? null : <p>{what}</p>}
      <p>{UNAVAILABLE_TEXT[result.reason]}</p>
      <p>
        No count, window or claim is shown in its place. A read that did not produce evidence is
        never converted into a zero.
      </p>
      <p className="cap dev-only">{'reason ' + result.reason}</p>
      <p className="sec-ink dev-only" style={{ fontSize: '13px' }}>
        {result.detail}
      </p>
    </StateBlock>
  );
}

/**
 * A named channel that is outside the capture contract.
 *
 * Distinct from a failed read: this measurement was never possible, and the
 * contract says why.
 */
export function UnavailableMeasure({
  name,
  reason,
  reasonCode,
}: {
  readonly name: string;
  readonly reason: string;
  readonly reasonCode: string;
}) {
  return (
    <li className="measure">
      <span className="name">{name}</span>
      <span className="tag tag-unknown">Unavailable</span>
      <span className="why">{reason}</span>
      <span className="cap dev-only">{'reason_code ' + reasonCode}</span>
    </li>
  );
}
