import {
  ContractError,
  asLiteral,
  asNullableString,
  asObject,
  asString,
  field,
  isPublicationId,
} from './narrow.ts';

/**
 * The dispute intake contract, without any transport.
 *
 * This module holds the bounds, the vocabularies, the wording and the checks
 * that both sides of the form need: the browser to state the limits before a
 * person types, and the server to check a submission before it sends anything.
 * It reaches no network, opens no file and imports nothing server-only, so the
 * same rules can be stated in both places without the transport following them
 * into a browser bundle.
 *
 * `lib/api/intake.ts` is the transport, and it is server-only.
 */

export const DISPUTE_REASONS = [
  'incorrect_fact',
  'missing_context',
  'identity_declaration',
  'source_coverage',
  'other',
] as const;

export type DisputeReason = (typeof DISPUTE_REASONS)[number];

/** What each reason covers, so a submitter picks the right one. */
export const DISPUTE_REASON_TEXT: Readonly<Record<DisputeReason, string>> = {
  incorrect_fact: 'A published value does not match the evidence it cites.',
  missing_context: 'A published account is accurate but leaves out something material.',
  identity_declaration: 'A registry declaration attributed here is wrong or out of date.',
  source_coverage: 'The captured source missed something it should have covered.',
  other: 'Something else. Say what in the description.',
};

export const DISPUTE_TARGET_KINDS = ['publication', 'agent', 'trace', 'observation'] as const;

export type DisputeTargetKind = (typeof DISPUTE_TARGET_KINDS)[number];

/** The identifier shapes the intake contract accepts, one per target kind. */
export const DISPUTE_TARGET_PATTERNS: Readonly<Record<DisputeTargetKind, RegExp>> = {
  publication: /^pub_[a-f0-9]{64}$/,
  agent: /^0x[a-f0-9]{64}$/,
  trace: /^(?:trace|cluster)_[a-f0-9]{64}$/,
  observation: /^obs_[a-f0-9]{64}$/,
};

export const DISPUTE_LIMITS = {
  /** The intake contract's own bounds, restated so the form can state them. */
  supportingTextMin: 20,
  supportingTextMax: 4000,
  supportingUrlMax: 2,
  supportingUrlMaxLength: 2048,
  privateContactMax: 320,
} as const;

export type DisputeSubmission = {
  readonly targetKind: DisputeTargetKind;
  readonly targetId: string;
  readonly reason: DisputeReason;
  readonly supportingText: string;
  /** Absolute https links, carried as text. Never fetched by this deployment. */
  readonly supportingUrls: readonly string[];
  /** Optional. Held privately by the operator and never published. */
  readonly privateContact: string | null;
  /** Must be empty. A value here means an automated client filled the form. */
  readonly honeypot: string;
};

export type ReceiptState = 'received' | 'triaged' | 'rejected' | 'expired' | 'closed';

export const RECEIPT_STATES: readonly ReceiptState[] = [
  'received',
  'triaged',
  'rejected',
  'expired',
  'closed',
];

/**
 * What a receipt state means to the person holding the token. None of these
 * sentences says whether the operator agreed: triage is a routing decision, not
 * a verdict on the evidence.
 */
export const RECEIPT_STATE_TEXT: Readonly<Record<ReceiptState, string>> = {
  received: 'The submission is in the intake spool and has not been triaged.',
  triaged: 'The submission was triaged. If it became a public case, the case ID is below.',
  rejected: 'The submission was rejected at intake. Public evidence is unchanged.',
  expired: 'The retention period for this receipt has passed.',
  closed: 'The case behind this receipt is closed.',
};

export type Receipt = {
  readonly receiptToken: string;
  readonly state: ReceiptState;
  readonly receivedAt: string;
  readonly updatedAt: string;
  /** Present only once a triaged submission became a public case. */
  readonly publicCaseId: string | null;
};

export type PublicCaseState = 'open' | 'under_review' | 'resolved' | 'closed';

export const PUBLIC_CASE_STATES: readonly PublicCaseState[] = [
  'open',
  'under_review',
  'resolved',
  'closed',
];

export const PUBLIC_CASE_STATE_TEXT: Readonly<Record<PublicCaseState, string>> = {
  open: 'The case is recorded and not yet under review.',
  under_review: 'The case is being examined against the evidence it names.',
  resolved: 'The case reached a conclusion. Any correction it produced is linked below.',
  closed: 'The case is closed. Public evidence and correction history are unchanged.',
};

export type PublicCase = {
  readonly publicCaseId: string;
  readonly state: PublicCaseState;
  readonly reason: DisputeReason;
  readonly targetKind: DisputeTargetKind;
  readonly targetId: string;
  readonly openedAt: string;
  readonly updatedAt: string;
  readonly closedAt: string | null;
  readonly correctionPublicationId: string | null;
};

const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const RECEIPT_TOKEN = /^receipt_[A-Za-z0-9_-]{43}$/;
const PUBLIC_CASE_ID = /^case_[a-f0-9]{32}$/;

function asIntakeTimestamp(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!ISO_MS.test(text)) throw new ContractError(path, 'expected an ISO-8601 UTC timestamp');
  return text;
}

export function isReceiptToken(value: string): boolean {
  return RECEIPT_TOKEN.test(value);
}

export function isPublicCaseId(value: string): boolean {
  return PUBLIC_CASE_ID.test(value);
}

export function parseReceipt(value: unknown, path = 'response'): Receipt {
  const source = asObject(value, path);
  const token = asString(field(source, 'receipt_token', path), path + '.receipt_token');
  if (!isReceiptToken(token)) {
    throw new ContractError(path + '.receipt_token', 'expected receipt_ followed by 43 characters');
  }
  const publicCaseId = asNullableString(
    field(source, 'public_case_id', path),
    path + '.public_case_id',
  );
  if (publicCaseId !== null && !isPublicCaseId(publicCaseId)) {
    throw new ContractError(path + '.public_case_id', 'expected case_ followed by 32 hex digits');
  }
  return {
    receiptToken: token,
    state: asLiteral(field(source, 'state', path), RECEIPT_STATES, path + '.state'),
    receivedAt: asIntakeTimestamp(field(source, 'received_at', path), path + '.received_at'),
    updatedAt: asIntakeTimestamp(field(source, 'updated_at', path), path + '.updated_at'),
    publicCaseId,
  };
}

export function parsePublicCase(value: unknown, path = 'response'): PublicCase {
  const source = asObject(value, path);
  const target = asObject(field(source, 'target', path), path + '.target');
  const correction = asNullableString(
    field(source, 'correction_publication_id', path),
    path + '.correction_publication_id',
  );
  // The superseding Publication is the one field on a public case that becomes
  // a link into evidence, and it arrives from the separate intake deployment,
  // so its shape is checked here rather than assumed. Anything that is not a
  // Publication identifier would send a reader to an address this product
  // cannot resolve inside a Publication.
  if (correction !== null && !isPublicationId(correction)) {
    throw new ContractError(
      path + '.correction_publication_id',
      'expected pub_ followed by a SHA-256',
    );
  }
  const closedAt = field(source, 'closed_at', path);
  const caseId = asString(field(source, 'public_case_id', path), path + '.public_case_id');
  if (!isPublicCaseId(caseId)) {
    throw new ContractError(path + '.public_case_id', 'expected case_ followed by 32 hex digits');
  }
  return {
    publicCaseId: caseId,
    state: asLiteral(field(source, 'state', path), PUBLIC_CASE_STATES, path + '.state'),
    reason: asLiteral(field(source, 'reason', path), DISPUTE_REASONS, path + '.reason'),
    targetKind: asLiteral(
      field(target, 'kind', path + '.target'),
      DISPUTE_TARGET_KINDS,
      path + '.target.kind',
    ),
    targetId: asString(field(target, 'id', path + '.target'), path + '.target.id'),
    openedAt: asIntakeTimestamp(field(source, 'opened_at', path), path + '.opened_at'),
    updatedAt: asIntakeTimestamp(field(source, 'updated_at', path), path + '.updated_at'),
    closedAt: closedAt === null ? null : asIntakeTimestamp(closedAt, path + '.closed_at'),
    correctionPublicationId: correction,
  };
}

/* ---------- validation ---------- */

export type SubmissionProblem = {
  /** Field name, matching the form control that carries it. */
  readonly field: string;
  readonly message: string;
};

/**
 * Check a submission against the intake contract before anything leaves this
 * process.
 *
 * The intake service validates independently and is the authority; this exists
 * so a person gets a specific message next to the field they need to fix,
 * rather than one rejection for the whole form.
 */
export function validateSubmission(
  submission: DisputeSubmission,
): readonly SubmissionProblem[] {
  const problems: SubmissionProblem[] = [];

  if (!DISPUTE_TARGET_PATTERNS[submission.targetKind].test(submission.targetId)) {
    problems.push({
      field: 'targetId',
      message: 'This is not the identifier shape a ' + submission.targetKind + ' uses.',
    });
  }

  const text = submission.supportingText.trim();
  if (text.length < DISPUTE_LIMITS.supportingTextMin) {
    problems.push({
      field: 'supportingText',
      message: 'Describe the problem in at least '
        + String(DISPUTE_LIMITS.supportingTextMin)
        + ' characters.',
    });
  }
  if (text.length > DISPUTE_LIMITS.supportingTextMax) {
    problems.push({
      field: 'supportingText',
      message: 'The description is limited to '
        + String(DISPUTE_LIMITS.supportingTextMax)
        + ' characters.',
    });
  }

  if (submission.supportingUrls.length > DISPUTE_LIMITS.supportingUrlMax) {
    problems.push({
      field: 'supportingUrls',
      message: 'At most ' + String(DISPUTE_LIMITS.supportingUrlMax) + ' links.',
    });
  }
  for (const url of submission.supportingUrls) {
    if (!url.startsWith('https://') || /\s/.test(url)) {
      problems.push({ field: 'supportingUrls', message: 'Links must be absolute https addresses.' });
      break;
    }
    if (url.length > DISPUTE_LIMITS.supportingUrlMaxLength) {
      problems.push({ field: 'supportingUrls', message: 'A link is longer than the contract allows.' });
      break;
    }
  }

  if (
    submission.privateContact !== null
    && submission.privateContact.length > DISPUTE_LIMITS.privateContactMax
  ) {
    problems.push({
      field: 'privateContact',
      message: 'Contact details are limited to '
        + String(DISPUTE_LIMITS.privateContactMax)
        + ' characters.',
    });
  }

  if (submission.honeypot !== '') {
    problems.push({ field: 'honeypot', message: 'This submission was not accepted.' });
  }

  return problems;
}

/** The exact request body the intake contract describes. */
export function toIntakeBody(submission: DisputeSubmission): Record<string, unknown> {
  return {
    schema_version: 1,
    target: { kind: submission.targetKind, id: submission.targetId },
    reason: submission.reason,
    supporting_text: submission.supportingText.trim(),
    supporting_urls: [...submission.supportingUrls],
    private_contact: submission.privateContact,
    honeypot: submission.honeypot,
  };
}
