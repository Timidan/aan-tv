import 'server-only';

import { parsed, readJson } from './client.ts';
import type { EvidenceEnvelope, LiveMonitorClock, PublicationSelection } from './model.ts';
import { isPublicationId } from './narrow.ts';
import { parseCurrentPublication, parseEvidenceEnvelope, parseLiveMonitorClock } from './parse.ts';
import { ok, unavailable, type ReadResult } from './result.ts';
import type { OperationId } from './contracts/routes.ts';

/**
 * Publication-bound reads.
 *
 * One rendered evidence view resolves exactly one Publication, before it reads
 * anything, and pins every subsequent read to it. If a response names a
 * different Publication the result is withheld rather than merged, so a page
 * can never show two evidence boundaries as one account.
 */

/** Evidence pinned to a Publication is immutable; a year is the interface's own policy. */
const IMMUTABLE_REVALIDATE_SECONDS = 31_536_000;

/** The current pointer may move at any time, so it is revalidated. */
const CURRENT_REVALIDATE_SECONDS = 5;

/**
 * Select the Publication this view is bound to.
 *
 * With no pin, the signed current index decides. The read interface reports
 * whether that index verified under the operator's external public key; this
 * client renders nothing from an unverified selection and does not claim to
 * verify signatures itself.
 */
export async function selectPublication(pin?: string): Promise<ReadResult<PublicationSelection>> {
  if (pin !== undefined) {
    if (!isPublicationId(pin)) {
      return unavailable('rejected', 'A pinned Publication must be pub_ followed by a SHA-256.');
    }
    return ok({
      publicationId: pin,
      pinned: true,
      currentIndexSignatureVerified: false,
      previousPublicationId: null,
      promotedAt: null,
    });
  }

  const result = parsed(
    await readJson('getCurrentPublication', { revalidateSeconds: CURRENT_REVALIDATE_SECONDS }),
    (value) => parseCurrentPublication(value),
  );
  if (result.state !== 'ok') return result;
  return ok({
    publicationId: result.value.currentPublicationId,
    pinned: false,
    currentIndexSignatureVerified: result.value.signatureVerified,
    previousPublicationId: result.value.previousPublicationId,
    promotedAt: result.value.promotedAt,
  });
}

/**
 * Read one evidence route inside the selected Publication.
 *
 * The selected Publication travels with the request in whichever way the route
 * itself declares. Most routes take it as the `publication` query parameter set
 * below. A route addressed by Publication — the input pack is the one this
 * package reads — declares no query parameter at all, so the client drops the
 * one set here and the caller carries the selected identifier in the
 * `{publicationId}` path segment instead.
 *
 * Neither of those is the guarantee. The guarantee is the check below: the
 * response's own `publication_id` must equal the selection, so a request that
 * carried no pin, or carried the wrong one, is withheld here rather than
 * rendered beside evidence from a different boundary.
 */
export async function readEvidence<T>(
  operationId: OperationId,
  selection: PublicationSelection,
  parseData: (data: unknown, path: string) => T,
  options: {
    readonly pathParams?: Readonly<Record<string, string>>;
    readonly query?: Readonly<Record<string, string | undefined>>;
  } = {},
): Promise<ReadResult<EvidenceEnvelope<T>>> {
  const result = parsed(
    await readJson(operationId, {
      ...(options.pathParams === undefined ? {} : { pathParams: options.pathParams }),
      query: { ...options.query, publication: selection.publicationId },
      revalidateSeconds: IMMUTABLE_REVALIDATE_SECONDS,
    }),
    (value) => parseEvidenceEnvelope(value, parseData),
  );
  if (result.state !== 'ok') return result;

  if (result.value.publicationId !== selection.publicationId) {
    return unavailable(
      'publication_boundary_mismatch',
      'Requested ' + selection.publicationId + ' and received ' + result.value.publicationId + '.',
    );
  }
  return result;
}

/**
 * Read the Live Monitor clock.
 *
 * This is the one deliberately mutable read. It is never cached, never mixed
 * into an evidence envelope, and carries no derived activity: the contract that
 * produces it rejects additional fields.
 */
export async function readLiveMonitor(): Promise<ReadResult<LiveMonitorClock>> {
  return parsed(
    await readJson('getStatus', { revalidateSeconds: false }),
    (value) => parseLiveMonitorClock(value),
  );
}
