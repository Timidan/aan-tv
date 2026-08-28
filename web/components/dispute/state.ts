import type { Receipt, SubmissionProblem } from '@/lib/api/dispute.ts';
import type { UnavailableReason } from '@/lib/api/result.ts';

/**
 * The state a dispute form renders from.
 *
 * It lives beside the form rather than beside the server action, because a
 * module marked `'use server'` may export only async functions: a shared
 * initial value cannot live there. It is also what keeps the boundary visible.
 * Nothing in these shapes carries what a person typed. There is no field for
 * the description, the links or the contact detail, so a re-render after a
 * rejection cannot put private content back on the page.
 */

export type DisputeFormState =
  | { readonly status: 'idle' }
  /** Checked here and not sent anywhere. Field names and messages only. */
  | { readonly status: 'rejected'; readonly problems: readonly SubmissionProblem[] }
  /** Sent, and intake did not accept it. Public evidence is unchanged. */
  | { readonly status: 'unavailable'; readonly reason: UnavailableReason; readonly detail: string }
  /** Accepted. The receipt token is in this response body and nowhere else. */
  | { readonly status: 'accepted'; readonly receipt: Receipt };

export const INITIAL_DISPUTE_FORM_STATE: DisputeFormState = { status: 'idle' };

export type ReceiptLookupState =
  | { readonly status: 'idle' }
  | { readonly status: 'unavailable'; readonly reason: UnavailableReason; readonly detail: string }
  | { readonly status: 'found'; readonly receipt: Receipt };

export const INITIAL_RECEIPT_LOOKUP_STATE: ReceiptLookupState = { status: 'idle' };
