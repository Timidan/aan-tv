/**
 * Every read either produces a value or explains, in one typed reason, why no
 * value may be shown.
 *
 * There is deliberately no partial result. The read interface withholds
 * evidence when a Publication, or the verified bytes a record needs, does not
 * pass its checks, and this layer preserves that: a read that did not complete
 * never degrades into a zero, an empty list or a blank number.
 */

export const UNAVAILABLE_REASONS = [
  /** No read interface is configured for this deployment. */
  'not_configured',
  /** Configuration is present but unusable. */
  'invalid_configuration',
  /** The read interface could not be reached, or did not answer in time. */
  'unreachable',
  /**
   * The read interface responded, but withheld evidence. It returns this
   * whenever a verification or verified-byte check stands between it and the
   * evidence: a Publication or signed current index that did not verify, a
   * checksum or inventory it could not confirm, schema or file bytes it could
   * not serve from the verified inventory, a missing trace entry point. One
   * problem type covers all of them, so this reason must not be narrowed to a
   * signature.
   */
  'evidence_withheld',
  /** The requested resource is not part of the selected Publication. */
  'not_found',
  /** The request was rejected by the read interface. */
  'rejected',
  /**
   * A response named a different Publication than the one selected for this
   * view. Nothing is rendered from a mixed evidence boundary.
   */
  'publication_boundary_mismatch',
  /** The response did not match the contract this client was generated from. */
  'contract_mismatch',
  /** Any other failure. */
  'unexpected',
] as const;

export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

export type Unavailable = {
  readonly state: 'unavailable';
  readonly reason: UnavailableReason;
  /** Non-sensitive operator-facing detail. Safe to render. */
  readonly detail: string;
};

export type ReadResult<T> = { readonly state: 'ok'; readonly value: T } | Unavailable;

export function ok<T>(value: T): ReadResult<T> {
  return { state: 'ok', value };
}

export function unavailable(reason: UnavailableReason, detail: string): Unavailable {
  return { state: 'unavailable', reason, detail };
}

export function isOk<T>(result: ReadResult<T>): result is { state: 'ok'; value: T } {
  return result.state === 'ok';
}

/** Short sentence naming what is not being shown, and why. Never a number. */
export const UNAVAILABLE_TEXT: Readonly<Record<UnavailableReason, string>> = {
  not_configured: 'No read interface is configured, so no evidence was requested.',
  invalid_configuration: 'The configured read interface address is unusable, so no evidence was requested.',
  unreachable: 'The read interface did not answer, so no evidence could be read.',
  evidence_withheld:
    'The read interface withheld this evidence because a verification check on the Publication did not pass. Its one problem type covers a signature, a checksum, an inventory or verified bytes it could not serve, and does not say which.',
  not_found: 'The selected Publication does not contain this record.',
  rejected: 'The read interface rejected this request.',
  publication_boundary_mismatch:
    'A response named a different Publication than the one selected for this view, so nothing from it is shown.',
  contract_mismatch: 'A response did not match the published contract, so nothing from it is shown.',
  unexpected: 'This evidence could not be read.',
};
