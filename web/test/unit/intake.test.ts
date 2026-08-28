import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveIntakeInterfaceConfig } from '@/lib/api/config.ts';
import {
  DISPUTE_LIMITS,
  isPublicCaseId,
  isReceiptToken,
  parsePublicCase,
  parseReceipt,
  toIntakeBody,
  validateSubmission,
  type DisputeSubmission,
} from '@/lib/api/dispute.ts';
import { readPublicCase, readReceiptStatus, submitDispute } from '@/lib/api/intake.ts';
import { FIXTURE_PUBLICATION_ID } from '@/test/fixtures/publications/envelope.ts';
import { FIXTURE_INTAKE_BASE_URL } from '@/test/fixtures/publications/server.ts';

/**
 * The dispute intake boundary.
 *
 * These are the checks that matter more than any rendering: intake never
 * fetches a submitted URL, never returns a private field, never puts a receipt
 * token in a URL, and never reaches the read interface.
 */

const RECEIPT_TOKEN = 'receipt_' + 'A'.repeat(43);
const PUBLIC_CASE_ID = 'case_' + 'a'.repeat(32);

function submission(overrides: Partial<DisputeSubmission> = {}): DisputeSubmission {
  return {
    targetKind: 'publication',
    targetId: FIXTURE_PUBLICATION_ID,
    reason: 'incorrect_fact',
    supportingText: 'This value does not match the evidence reference it cites on the page.',
    supportingUrls: [],
    privateContact: null,
    honeypot: '',
    ...overrides,
  };
}

function receiptBody(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    schema_version: 1,
    receipt_token: RECEIPT_TOKEN,
    state: 'received',
    received_at: '2026-08-27T10:00:00.000Z',
    updated_at: '2026-08-27T10:00:00.000Z',
    public_case_id: null,
    ...overrides,
  };
}

function stubIntake(body: unknown, status = 202) {
  const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ));
  vi.stubEnv('AAN_INTAKE_BASE_URL', FIXTURE_INTAKE_BASE_URL);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('intake configuration', () => {
  it('is closed until a separate base URL is configured', () => {
    const config = resolveIntakeInterfaceConfig({});
    expect(config.configured).toBe(false);
    if (!config.configured) expect(config.reason).toBe('not_configured');
  });

  it('never falls back to the read interface base URL', () => {
    const config = resolveIntakeInterfaceConfig({ AAN_API_BASE_URL: 'http://127.0.0.1:4999' });
    expect(config.configured).toBe(false);
  });

  it('rejects a base URL carrying a query string', () => {
    const config = resolveIntakeInterfaceConfig({
      AAN_INTAKE_BASE_URL: 'https://intake.example/?a=1',
    });
    expect(config.configured).toBe(false);
  });
});

describe('submission checks', () => {
  it('accepts a well-formed submission', () => {
    expect(validateSubmission(submission())).toEqual([]);
  });

  it('rejects an identifier of the wrong shape for its kind', () => {
    const problems = validateSubmission(submission({ targetKind: 'agent' }));
    expect(problems.map((problem) => problem.field)).toContain('targetId');
  });

  it('rejects a description shorter than the contract allows', () => {
    const problems = validateSubmission(submission({ supportingText: 'too short' }));
    expect(problems.map((problem) => problem.field)).toContain('supportingText');
  });

  it('rejects more links than the contract allows', () => {
    const problems = validateSubmission(submission({
      supportingUrls: ['https://a.example/1', 'https://a.example/2', 'https://a.example/3'],
    }));
    expect(problems.map((problem) => problem.field)).toContain('supportingUrls');
  });

  it('rejects a link that is not absolute https', () => {
    const problems = validateSubmission(submission({ supportingUrls: ['http://a.example/1'] }));
    expect(problems.map((problem) => problem.field)).toContain('supportingUrls');
  });

  it('rejects a filled honeypot', () => {
    const problems = validateSubmission(submission({ honeypot: 'x' }));
    expect(problems.map((problem) => problem.field)).toContain('honeypot');
  });

  it('never reports a problem that repeats what was typed', () => {
    const secret = 'a private detail that must not be echoed back';
    const problems = validateSubmission(submission({
      supportingText: secret,
      privateContact: 'x'.repeat(DISPUTE_LIMITS.privateContactMax + 1),
    }));
    for (const problem of problems) {
      expect(problem.message).not.toContain(secret);
      expect(problem.message).not.toContain('xxxx');
    }
  });
});

describe('submitting a dispute', () => {
  it('sends exactly one request, to the intake base URL', async () => {
    const fetchMock = stubIntake(receiptBody());
    const result = await submitDispute(submission());

    expect(result.state).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0]))
      .toBe(FIXTURE_INTAKE_BASE_URL + '/intake/v1/disputes');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
  });

  it('never fetches a submitted link', async () => {
    const fetchMock = stubIntake(receiptBody());
    await submitDispute(submission({
      supportingUrls: ['https://submitted.example/one', 'https://submitted.example/two'],
    }));

    const requested = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(requested).toHaveLength(1);
    for (const url of requested) {
      expect(url.startsWith(FIXTURE_INTAKE_BASE_URL)).toBe(true);
      expect(url).not.toContain('submitted.example');
    }
  });

  it('carries the links to the operator as text in the body', () => {
    const body = toIntakeBody(submission({ supportingUrls: ['https://submitted.example/one'] }));
    expect(body.supporting_urls).toEqual(['https://submitted.example/one']);
    expect(body.schema_version).toBe(1);
    expect(body.honeypot).toBe('');
  });

  it('sends nothing at all when the submission does not pass its own checks', async () => {
    const fetchMock = stubIntake(receiptBody());
    const result = await submitDispute(submission({ honeypot: 'bot' }));
    expect(result.state).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('withholds rather than inventing a receipt when intake is unconfigured', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const result = await submitDispute(submission());
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') expect(result.reason).toBe('not_configured');
  });

  it('reports a rate limit as a bounded rejection, not as an error page', async () => {
    stubIntake({ detail: '' }, 429);
    const result = await submitDispute(submission());
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') {
      expect(result.reason).toBe('rejected');
      expect(result.detail).toContain('submission limit');
    }
  });
});

describe('receipt capability semantics', () => {
  it('recognises only a contract-shaped token', () => {
    expect(isReceiptToken(RECEIPT_TOKEN)).toBe(true);
    expect(isReceiptToken('receipt_short')).toBe(false);
    expect(isReceiptToken(PUBLIC_CASE_ID)).toBe(false);
  });

  it('puts the token in the request path only, never in a query string', async () => {
    const fetchMock = stubIntake(receiptBody(), 200);
    await readReceiptStatus(RECEIPT_TOKEN);

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(url.search).toBe('');
    expect(url.pathname).toBe('/intake/v1/disputes/' + RECEIPT_TOKEN + '/status');
  });

  it('rejects a malformed token before any request is made', async () => {
    const fetchMock = stubIntake(receiptBody(), 200);
    const result = await readReceiptStatus('not-a-token');
    expect(result.state).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads state and timestamps and nothing else', () => {
    const receipt = parseReceipt(receiptBody({
      // Fields the contract does not describe are not read into the view model.
      supporting_text: 'private',
      private_contact: 'private',
      ip_hash: 'private',
    }));
    expect(Object.keys(receipt).sort()).toEqual([
      'publicCaseId',
      'receiptToken',
      'receivedAt',
      'state',
      'updatedAt',
    ]);
  });

  it('has no public case before triage opens one', () => {
    expect(parseReceipt(receiptBody()).publicCaseId).toBeNull();
    expect(parseReceipt(receiptBody({ state: 'triaged', public_case_id: PUBLIC_CASE_ID }))
      .publicCaseId).toBe(PUBLIC_CASE_ID);
  });
});

describe('public cases', () => {
  const caseBody = {
    schema_version: 1,
    public_case_id: PUBLIC_CASE_ID,
    state: 'under_review',
    target: { kind: 'publication', id: FIXTURE_PUBLICATION_ID },
    reason: 'incorrect_fact',
    opened_at: '2026-08-27T10:00:00.000Z',
    updated_at: '2026-08-27T11:00:00.000Z',
    closed_at: null,
    correction_publication_id: null,
  };

  it('recognises only a contract-shaped case identifier', () => {
    expect(isPublicCaseId(PUBLIC_CASE_ID)).toBe(true);
    expect(isPublicCaseId(RECEIPT_TOKEN)).toBe(false);
  });

  it('carries no submitted or private field', () => {
    const publicCase = parsePublicCase(caseBody);
    const serialized = JSON.stringify(publicCase);
    expect(serialized).not.toContain('supporting');
    expect(serialized).not.toContain('contact');
    expect(Object.keys(publicCase).sort()).toEqual([
      'closedAt',
      'correctionPublicationId',
      'openedAt',
      'publicCaseId',
      'reason',
      'state',
      'targetId',
      'targetKind',
      'updatedAt',
    ]);
  });

  it('rejects a malformed case identifier before any request is made', async () => {
    const fetchMock = stubIntake(caseBody, 200);
    const result = await readPublicCase('case_short');
    expect(result.state).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a superseding Publication of the contract’s own shape', () => {
    const publicCase = parsePublicCase({
      ...caseBody,
      state: 'resolved',
      correction_publication_id: FIXTURE_PUBLICATION_ID,
    });
    expect(publicCase.correctionPublicationId).toBe(FIXTURE_PUBLICATION_ID);
  });

  it('rejects a superseding Publication that is not a Publication identifier', () => {
    // This field becomes a link into evidence. Intake is a separate deployment,
    // so the shape is checked here rather than assumed.
    expect(() => parsePublicCase({
      ...caseBody,
      correction_publication_id: 'https://example.invalid/somewhere-else',
    })).toThrow('correction_publication_id');
    expect(() => parsePublicCase({
      ...caseBody,
      correction_publication_id: 'pub_short',
    })).toThrow('correction_publication_id');
  });

  it('turns that rejection into a withheld read rather than a rendered link', async () => {
    stubIntake({ ...caseBody, correction_publication_id: 'not-a-publication' }, 200);
    const result = await readPublicCase(PUBLIC_CASE_ID);
    expect(result.state === 'unavailable' ? result.reason : result.state)
      .toBe('contract_mismatch');
  });
});

describe('the intake transport never leaves its configured origin', () => {
  it('asks fetch to error on a redirect rather than follow one', async () => {
    const fetchMock = stubIntake(receiptBody());
    await submitDispute(submission());
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('error');
  });

  it('asks fetch to error on a redirect when reading a receipt', async () => {
    const fetchMock = stubIntake(receiptBody(), 200);
    await readReceiptStatus(RECEIPT_TOKEN);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.redirect).toBe('error');
  });

  it('treats a redirect as no answer, and does not send the submission again', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => {
      // What `fetch` does with `redirect: 'error'` when a 3xx arrives.
      throw new TypeError('unexpected redirect');
    });
    vi.stubEnv('AAN_INTAKE_BASE_URL', FIXTURE_INTAKE_BASE_URL);
    vi.stubGlobal('fetch', fetchMock);

    const result = await submitDispute(submission());
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unreachable');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
