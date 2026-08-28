import 'server-only';

import { resolveIntakeInterfaceConfig, type IntakeInterfaceConfig } from './config.ts';
import {
  isPublicCaseId,
  isReceiptToken,
  parsePublicCase,
  parseReceipt,
  toIntakeBody,
  validateSubmission,
  type DisputeSubmission,
  type PublicCase,
  type Receipt,
} from './dispute.ts';
import { ok, unavailable, type ReadResult } from './result.ts';
import { INTAKE_ROUTES, type IntakeOperationId } from './contracts/intake-routes.ts';

/**
 * Dispute intake transport: the only write this package performs.
 *
 * Everything about this module is deliberately narrow.
 *
 *   - It speaks to the isolated intake base URL and nothing else. It cannot
 *     reach the read interface, and the read layer cannot reach it.
 *   - It never fetches a submitted URL. Supporting links travel as text inside
 *     the request body; nothing here, and nothing downstream of here, opens
 *     one. Fetching a submitted link would turn intake into a request forgery
 *     surface aimed at whatever the submitter chose.
 *   - It returns a receipt and nothing else. A receipt is a capability: whoever
 *     holds the token can read that one submission's state. It is never listed,
 *     never enumerated, and never rendered into a page that a search engine or
 *     a shared link could carry, so it is handed back once for the submitter to
 *     keep.
 *   - Receipt status carries state and timestamps only. Submitted text, contact
 *     details, IP hashes, abuse metadata and operator notes are not part of the
 *     contract and are not read here.
 */

/* ---------- transport ---------- */


function intakeUrl(
  baseUrl: string,
  operationId: IntakeOperationId,
  pathParams: Readonly<Record<string, string>> = {},
): string {
  const operation = INTAKE_ROUTES[operationId];
  let path: string = operation.path;
  for (const name of operation.pathParams) {
    const value = pathParams[name];
    if (value === undefined) throw new Error('Missing path parameter: ' + name);
    path = path.split('{' + name + '}').join(encodeURIComponent(value));
  }
  return baseUrl + path;
}

async function intakeRequest(
  config: IntakeInterfaceConfig,
  operationId: IntakeOperationId,
  options: {
    readonly pathParams?: Readonly<Record<string, string>>;
    readonly body?: unknown;
  } = {},
): Promise<ReadResult<unknown>> {
  if (!config.configured) {
    return unavailable(
      config.reason === 'not_configured' ? 'not_configured' : 'invalid_configuration',
      config.detail,
    );
  }

  const operation = INTAKE_ROUTES[operationId];
  let url: string;
  try {
    url = intakeUrl(config.baseUrl, operationId, options.pathParams ?? {});
  } catch (error) {
    return unavailable('rejected', error instanceof Error ? error.message : 'Bad request.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); }, config.timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: operation.method,
      headers: options.body === undefined
        ? { accept: 'application/json, application/problem+json' }
        : {
          accept: 'application/json, application/problem+json',
          'content-type': 'application/json',
        },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      // A redirect is never followed. This request carries a submission, or a
      // receipt token that is a capability; a 3xx would hand either to an
      // origin this deployment did not configure. A redirect is treated as no
      // answer at all, and nothing is sent again.
      redirect: 'error',
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch {
    return unavailable('unreachable', 'The intake interface did not respond in time.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    return unavailable(
      response.status === 404 ? 'not_found' : response.status < 500 ? 'rejected' : 'unexpected',
      await intakeProblemDetail(response),
    );
  }

  try {
    return ok(await response.json());
  } catch {
    return unavailable('contract_mismatch', 'The intake interface returned a body that is not JSON.');
  }
}

/**
 * Read the `detail` of an RFC 9457 problem from intake.
 *
 * The intake contract documents this field as non-sensitive. It never echoes
 * submitted text back, so showing it cannot leak a submission.
 */
async function intakeProblemDetail(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body !== null && typeof body === 'object' && !Array.isArray(body)) {
      const detail = (body as Record<string, unknown>).detail;
      if (typeof detail === 'string' && detail !== '') return detail;
    }
  } catch {
    // Fall through to the status-only message.
  }
  if (response.status === 429) {
    return 'This address has reached the submission limit for the current hour.';
  }
  if (response.status === 413) return 'The submission is larger than the intake contract allows.';
  return 'The intake interface responded with status ' + String(response.status) + '.';
}

function parsedIntake<T>(result: ReadResult<unknown>, parse: (value: unknown) => T): ReadResult<T> {
  if (result.state !== 'ok') return result;
  try {
    return ok(parse(result.value));
  } catch (error) {
    return unavailable(
      'contract_mismatch',
      error instanceof Error ? error.message : 'The intake response did not match its contract.',
    );
  }
}

/** Submit one dispute. Returns the receipt, or a typed reason it was not accepted. */
export async function submitDispute(
  submission: DisputeSubmission,
  config: IntakeInterfaceConfig = resolveIntakeInterfaceConfig(),
): Promise<ReadResult<Receipt>> {
  const problems = validateSubmission(submission);
  if (problems.length > 0) {
    return unavailable('rejected', problems.map((problem) => problem.message).join(' '));
  }
  return parsedIntake(
    await intakeRequest(config, 'submitDispute', { body: toIntakeBody(submission) }),
    (value) => parseReceipt(value),
  );
}

/** Read one receipt's state. The token is the only way to reach it. */
export async function readReceiptStatus(
  receiptToken: string,
  config: IntakeInterfaceConfig = resolveIntakeInterfaceConfig(),
): Promise<ReadResult<Receipt>> {
  if (!isReceiptToken(receiptToken)) {
    return unavailable('rejected', 'That is not the shape of a receipt token.');
  }
  return parsedIntake(
    await intakeRequest(config, 'getDisputeReceiptStatus', { pathParams: { receiptToken } }),
    (value) => parseReceipt(value),
  );
}

/** Read one triaged public case. It carries no submitted or private field. */
export async function readPublicCase(
  publicCaseId: string,
  config: IntakeInterfaceConfig = resolveIntakeInterfaceConfig(),
): Promise<ReadResult<PublicCase>> {
  if (!isPublicCaseId(publicCaseId)) {
    return unavailable('rejected', 'That is not the shape of a public case identifier.');
  }
  return parsedIntake(
    await intakeRequest(config, 'getPublicDisputeCase', { pathParams: { publicCaseId } }),
    (value) => parsePublicCase(value),
  );
}
