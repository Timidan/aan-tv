import { StateBlock } from '@/components/states/StateBlock.tsx';
import { RECEIPT_STATE_TEXT, type Receipt } from '@/lib/api/dispute.ts';

/**
 * A receipt, shown once.
 *
 * The token is a capability, not an identifier. Anyone holding it can read that
 * one submission's state, so the panel says so plainly and the token is never
 * written anywhere this deployment controls: not into a URL, not into a
 * redirect, not into a cookie, not into a log.
 *
 * Receipt status carries state and timestamps only. It never carries the
 * submitted text, the links, the contact detail, an address hash, or an
 * operator's notes, because the contract behind it does not return them.
 */

export const RECEIPT_CAPABILITY_SENTENCE =
  'This token is the only way to check this submission. Keep it somewhere private: anyone who has it can read this submission’s state. It is shown here once and is not stored by this page, not put in the address bar, and not recoverable if it is lost.';

export function ReceiptPanel({
  receipt,
  heading = 'Submission received',
  showToken = true,
}: {
  readonly receipt: Receipt;
  readonly heading?: string;
  /**
   * The token is printed only on the response that created it. A later status
   * lookup already has the token and does not print it again.
   */
  readonly showToken?: boolean;
}) {
  return (
    <StateBlock heading={heading} marker={<p className="mono">Receipt</p>}>
      {showToken ? (
        <>
          <p>{RECEIPT_CAPABILITY_SENTENCE}</p>
          <pre className="cmd">{receipt.receiptToken}</pre>
        </>
      ) : null}

      <dl>
        <div className="kv">
          <dt>State</dt>
          <dd>{receipt.state}</dd>
        </div>
        <div className="kv">
          <dt>Received</dt>
          <dd>
            <time dateTime={receipt.receivedAt}>{receipt.receivedAt}</time>
          </dd>
        </div>
        <div className="kv">
          <dt>Last updated</dt>
          <dd>
            <time dateTime={receipt.updatedAt}>{receipt.updatedAt}</time>
          </dd>
        </div>
        <div className="kv">
          <dt>Public case</dt>
          <dd>
            {receipt.publicCaseId === null
              ? 'None. A submission becomes a public case only if triage opens one.'
              : receipt.publicCaseId}
          </dd>
        </div>
      </dl>

      <p>{RECEIPT_STATE_TEXT[receipt.state]}</p>
      <p className="cap">
        {'This status carries state and timestamps only. It never returns what was submitted.'}
      </p>
    </StateBlock>
  );
}
