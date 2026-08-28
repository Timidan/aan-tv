'use client';

import { useActionState } from 'react';

import { ReceiptPanel } from '@/components/dispute/ReceiptPanel.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import {
  INITIAL_RECEIPT_LOOKUP_STATE,
  type ReceiptLookupState,
} from '@/components/dispute/state.ts';
import { domId } from '@/lib/accessibility/ids.ts';

/**
 * Check one submission with its receipt token.
 *
 * The token is submitted as a form body, never as a query string, so it stays
 * out of the address bar, browser history, referrer headers and access logs.
 * The result is state and timestamps: the submitted text, the links and the
 * contact detail are not part of the status contract and cannot be read back
 * through it.
 */
export function ReceiptLookup({
  action,
}: {
  readonly action: (
    state: ReceiptLookupState,
    form: FormData,
  ) => Promise<ReceiptLookupState>;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_RECEIPT_LOOKUP_STATE);

  return (
    <>
      <form action={formAction} className="intake-form">
        <div className="field">
          <label className="cap" htmlFor={domId('receipt-token')}>
            Receipt token
          </label>
          <input
            id={domId('receipt-token')}
            name="receiptToken"
            type="text"
            required
            autoComplete="off"
            spellCheck={false}
            aria-describedby={domId('receipt-token-help')}
          />
          <p className="cap" id={domId('receipt-token-help')}>
            {'The token you were given when you submitted. It is sent in the request body, not '
              + 'in the address bar, so it does not end up in your history or in a server log.'}
          </p>
        </div>
        <p>
          <button className="btn" type="submit" disabled={pending}>
            {pending ? 'Checking…' : 'Check this submission'}
          </button>
        </p>
      </form>

      <div aria-live="polite">
        {state.status === 'found' ? (
          <ReceiptPanel receipt={state.receipt} heading="Submission status" showToken={false} />
        ) : null}
        {state.status === 'unavailable' ? (
          <StateBlock
            heading="No status"
            tone="unknown"
            marker={<p className="mono sec-ink">Nothing to show</p>}
          >
            <p>{state.detail}</p>
          </StateBlock>
        ) : null}
      </div>
    </>
  );
}
