'use server';

import type { DisputeFormState, ReceiptLookupState } from '@/components/dispute/state.ts';
import {
  DISPUTE_REASONS,
  DISPUTE_TARGET_KINDS,
  validateSubmission,
  type DisputeReason,
  type DisputeSubmission,
  type DisputeTargetKind,
} from '@/lib/api/dispute.ts';
import { readReceiptStatus, submitDispute } from '@/lib/api/intake.ts';

/**
 * The dispute write path.
 *
 * These actions run on the server and are the only place this package sends
 * anything anywhere. Three rules hold throughout:
 *
 *   - the outbound request goes to the isolated intake base URL and nowhere
 *     else. A submitted link is carried as text in the body; it is never
 *     opened, resolved, previewed or checked by fetching it;
 *   - nothing the submitter typed comes back. The returned state carries field
 *     names and messages, never the submitted text, the links or the contact
 *     detail, so a re-render cannot put private content back into the page;
 *   - the receipt token is returned once, in the body of this response. It is
 *     never put in a URL, a redirect, a cookie or a log, because the token is
 *     the capability: whoever holds it can read that submission's state.
 */

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

function targetKind(value: string): DisputeTargetKind {
  return DISPUTE_TARGET_KINDS.find((kind) => kind === value) ?? 'publication';
}

function reason(value: string): DisputeReason {
  return DISPUTE_REASONS.find((entry) => entry === value) ?? 'other';
}

/** Read the submission out of the form without keeping any of it afterwards. */
function readSubmission(form: FormData): DisputeSubmission {
  const contact = text(form, 'privateContact').trim();
  return {
    targetKind: targetKind(text(form, 'targetKind')),
    targetId: text(form, 'targetId').trim(),
    reason: reason(text(form, 'reason')),
    supportingText: text(form, 'supportingText'),
    supportingUrls: [text(form, 'supportingUrl1'), text(form, 'supportingUrl2')]
      .map((url) => url.trim())
      .filter((url) => url !== ''),
    privateContact: contact === '' ? null : contact,
    honeypot: text(form, 'honeypot'),
  };
}

export async function submitDisputeAction(
  _previous: DisputeFormState,
  form: FormData,
): Promise<DisputeFormState> {
  const submission = readSubmission(form);

  const problems = validateSubmission(submission);
  if (problems.length > 0) return { status: 'rejected', problems };

  const result = await submitDispute(submission);
  if (result.state !== 'ok') {
    return { status: 'unavailable', reason: result.reason, detail: result.detail };
  }
  return { status: 'accepted', receipt: result.value };
}

/**
 * Look up one receipt.
 *
 * The token arrives in a POST body rather than a query string, so it does not
 * enter the address bar, the browser history, a referrer header or a server
 * access log. A capability in a URL is a capability that leaks.
 */
export async function lookUpReceiptAction(
  _previous: ReceiptLookupState,
  form: FormData,
): Promise<ReceiptLookupState> {
  const result = await readReceiptStatus(text(form, 'receiptToken').trim());
  if (result.state !== 'ok') {
    return {
      status: 'unavailable',
      reason: result.reason,
      detail: result.reason === 'not_found'
        ? 'No submission matches that receipt. A receipt past its retention period is deleted, and a deleted receipt is indistinguishable from one that never existed.'
        : result.detail,
    };
  }
  return { status: 'found', receipt: result.value };
}
