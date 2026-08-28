import 'server-only';

import { resolveReadInterfaceConfig, type ReadInterfaceConfig } from './config.ts';
import { ContractError } from './narrow.ts';
import { ok, unavailable, type ReadResult } from './result.ts';
import { ROUTES, type OperationId } from './contracts/routes.ts';

/**
 * The only path between this package and AAN-TV evidence.
 *
 * It speaks the T09 HTTP contract and nothing else. It does not open the
 * evidence database, read a Publication directory from disk, import core
 * modules, or contact the Vara source. `server-only` makes that boundary a
 * build error rather than a convention.
 */

/**
 * The one problem document that licenses the withheld state.
 *
 * The read interface uses this discriminator, and only this one, when it
 * declines to serve evidence it could not verify. Its other 503,
 * `publication-unavailable`, is operational — the Live Monitor document could
 * not be read — and must not reach a reader as a statement about integrity.
 *
 * Everything else that can produce a 503 produces no discriminator at all: a
 * proxy's own error page, a load balancer with no upstream behind it, an HTML
 * maintenance notice. None of those has verified anything, and rendering one as
 * *Evidence could not be verified* would put an integrity verdict on the page
 * that no verification produced.
 *
 * This discriminator is also not narrower than that heading. The read interface
 * raises it for a Publication that did not verify, a checksum or inventory it
 * could not confirm, schema or file bytes missing from the verified inventory,
 * and a Publication with no Observation Trace entry point. Narrowing it to a
 * verdict about a signature would be the opposite mistake.
 */
const EVIDENCE_WITHHELD_PROBLEM_TYPE = 'https://aan.tv/problems/evidence-withheld';

/** The problem-type shape the read interface's contract declares. */
const PROBLEM_TYPE_PATTERN = /^https:\/\/aan\.tv\/problems\/[a-z0-9-]+$/;

/** An RFC 9457 problem document, validated against the published contract. */
type ProblemDocument = {
  readonly type: string;
  readonly title: string;
  readonly status: number;
  readonly detail: string;
  readonly instance: string;
};

export type RequestOptions = {
  readonly pathParams?: Readonly<Record<string, string>>;
  readonly query?: Readonly<Record<string, string | undefined>>;
  readonly config?: ReadInterfaceConfig;
  /**
   * Next.js revalidation window in seconds. Evidence pinned to a Publication is
   * immutable and may be cached; the Live Monitor clock must not be.
   */
  readonly revalidateSeconds?: number | false;
};

function buildUrl(
  baseUrl: string,
  operation: (typeof ROUTES)[OperationId],
  options: RequestOptions,
): string {
  let path: string = operation.path;
  for (const name of operation.pathParams) {
    const value = options.pathParams?.[name];
    if (value === undefined) throw new Error('Missing path parameter: ' + name);
    // Path segments are encoded individually; `getPublicationFile` takes a
    // multi-segment path, and the read interface rejects anything outside its
    // verified inventory.
    const encoded = name === 'path'
      ? value.split('/').map(encodeURIComponent).join('/')
      : encodeURIComponent(value);
    path = path.split('{' + name + '}').join(encoded);
  }

  const url = new URL(baseUrl + path);
  for (const name of operation.queryParams) {
    const value = options.query?.[name];
    if (value !== undefined) url.searchParams.set(name, value);
  }
  return url.toString();
}

/**
 * Perform one read. Returns the decoded JSON body, or a typed reason why no
 * value may be shown. It never throws for an expected unavailable result and
 * never substitutes a default value.
 */
export async function readJson(
  operationId: OperationId,
  options: RequestOptions = {},
): Promise<ReadResult<unknown>> {
  const config = options.config ?? resolveReadInterfaceConfig();
  if (!config.configured) {
    return unavailable(
      config.reason === 'not_configured' ? 'not_configured' : 'invalid_configuration',
      config.detail,
    );
  }

  const operation = ROUTES[operationId];
  let url: string;
  try {
    url = buildUrl(config.baseUrl, operation, options);
  } catch (error) {
    return unavailable('rejected', error instanceof Error ? error.message : 'Bad request.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); }, config.timeoutMs);
  let response: Response;
  try {
    response = await fetch(url, {
      method: operation.method,
      headers: { accept: 'application/json, application/problem+json' },
      // A redirect is never followed. The configured base URL is the whole
      // read boundary, and a 3xx would let whatever answers it move a read to
      // an origin this deployment did not configure. A redirect is treated as
      // no answer at all.
      redirect: 'error',
      signal: controller.signal,
      ...(options.revalidateSeconds === false ? { cache: 'no-store' as const } : {}),
      ...(typeof options.revalidateSeconds === 'number'
        ? { next: { revalidate: options.revalidateSeconds } }
        : {}),
    });
  } catch {
    return unavailable(
      'unreachable',
      'The read interface did not answer within ' + String(config.timeoutMs) + ' ms.',
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const problem = await readProblemDocument(response);
    return unavailable(
      statusReason(response.status, problem),
      problemDetail(response.status, problem),
    );
  }

  try {
    return ok(await response.json());
  } catch {
    return unavailable('contract_mismatch', 'The read interface returned a body that is not JSON.');
  }
}

/**
 * Name the reason a status carries.
 *
 * `evidence_withheld` is the only reason that means something about integrity,
 * so it is the only one that needs more than a number: a 503 has to arrive as
 * the read interface's own typed problem document, carrying the exact
 * discriminator that interface uses when it could not serve verified evidence.
 * Everything else a 503 can be is operational, and reads as `unexpected`.
 */
function statusReason(status: number, problem: ProblemDocument | null) {
  if (status === 404) return 'not_found' as const;
  if (status === 503) {
    return problem !== null && problem.type === EVIDENCE_WITHHELD_PROBLEM_TYPE
      ? ('evidence_withheld' as const)
      : ('unexpected' as const);
  }
  if (status >= 400 && status < 500) return 'rejected' as const;
  return 'unexpected' as const;
}

/**
 * Decode an RFC 9457 problem document, or return nothing.
 *
 * The media type has to be `application/problem+json`, every field the contract
 * requires has to be present and well formed, the `type` has to match the
 * problem namespace the read interface publishes, and the document's own
 * `status` has to agree with the HTTP status it arrived on. A body that misses
 * any of those is not this interface speaking, so nothing is read out of it —
 * not the reason, and not the detail.
 *
 * Unknown members are permitted. RFC 9457 defines problem documents as
 * extensible, and rejecting an added member would quietly downgrade a real
 * integrity report to an operational one.
 */
async function readProblemDocument(response: Response): Promise<ProblemDocument | null> {
  const mediaType = (response.headers.get('content-type') ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase();
  if (mediaType !== 'application/problem+json') return null;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return null;

  const source = body as Record<string, unknown>;
  const { type, title, status, detail, instance } = source;
  if (typeof type !== 'string' || !PROBLEM_TYPE_PATTERN.test(type)) return null;
  if (typeof title !== 'string' || title === '') return null;
  if (typeof detail !== 'string' || detail === '') return null;
  if (typeof instance !== 'string' || instance === '') return null;
  if (typeof status !== 'number' || !Number.isInteger(status)) return null;
  if (status !== response.status) return null;
  return { type, title, status, detail, instance };
}

/**
 * The operator-facing sentence for a read that produced no value.
 *
 * The read interface documents its problem `detail` as non-sensitive, so it is
 * safe to show. It is only shown when the whole document validated: text lifted
 * out of an unvalidated body would be an unknown intermediary's wording
 * rendered as this interface's own.
 */
function problemDetail(status: number, problem: ProblemDocument | null): string {
  if (problem !== null) return problem.detail;
  return 'The read interface responded with status ' + String(status)
    + ', and no problem document this client could check against the published contract.';
}

/** Apply a parser, converting a contract violation into an unavailable state. */
export function parsed<T>(result: ReadResult<unknown>, parse: (value: unknown) => T): ReadResult<T> {
  if (result.state !== 'ok') return result;
  try {
    return ok(parse(result.value));
  } catch (error) {
    return unavailable(
      'contract_mismatch',
      error instanceof ContractError || error instanceof Error
        ? error.message
        : 'The response did not match the published contract.',
    );
  }
}
