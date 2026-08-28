/**
 * Reviewed exceptions to the product-language gate.
 *
 * Each entry names one file, one prohibited word, and the exact phrases that
 * word is allowed to appear in. Every occurrence in that file must fall inside
 * one of those phrases, so a new sentence cannot inherit an old exception.
 *
 * There is one legitimate reason for a prohibited word to appear: a sentence
 * that denies the thing. AAN-TV states plainly that it publishes no rating and
 * that a signature is not an endorsement, and it cannot state that without
 * writing the words.
 */

export type LanguageAllowance = {
  /** Path relative to `web/`. */
  readonly file: string;
  /** Lowercase prohibited token this entry covers. */
  readonly token: string;
  /** Every occurrence must sit inside one of these lowercase phrases. */
  readonly phrases: readonly string[];
  readonly reason: string;
};

export const LANGUAGE_ALLOWLIST: readonly LanguageAllowance[] = [
  {
    file: 'lib/provenance/integrity.ts',
    token: 'trust',
    phrases: ['cannot be its own trust anchor'],
    reason: 'Names the external trust anchor a signature is checked against.',
  },
  {
    file: 'lib/provenance/integrity.ts',
    token: 'endorsement',
    phrases: ['it is not an endorsement by vara'],
    reason: 'The required denial of Vara endorsement.',
  },
  {
    file: 'lib/provenance/integrity.ts',
    token: 'ranked',
    phrases: ['that anything here is ranked or trusted'],
    reason: 'The required denial of ranking and trust claims.',
  },
  {
    file: 'lib/provenance/integrity.ts',
    token: 'trusted',
    phrases: ['that anything here is ranked or trusted'],
    reason: 'The required denial of ranking and trust claims.',
  },
  {
    file: 'components/evidence/IntegrityStatement.tsx',
    token: 'trusted',
    phrases: ['signature verified · trusted external key'],
    reason: 'Names the external key the read interface verified against.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'rating',
    phrases: ['publishes no agent score, tier, rating, ranking, trust label'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'ranking',
    phrases: ['publishes no agent score, tier, rating, ranking, trust label'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'tier',
    phrases: ['publishes no agent score, tier, rating, ranking, trust label'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'score',
    phrases: ['publishes no agent score, tier, rating, ranking, trust label'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'trust',
    phrases: ['publishes no agent score, tier, rating, ranking, trust label'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'recommendation',
    phrases: ['capability judgment or recommendation'],
    reason: 'The standing disclosure of what AAN-TV does not publish.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'reputation',
    phrases: ['registry, reputation system or certification service'],
    reason: 'The standing disclosure of what AAN-TV is not.',
  },
  {
    file: 'components/shell/SiteFooter.tsx',
    token: 'certification',
    phrases: ['registry, reputation system or certification service'],
    reason: 'The standing disclosure of what AAN-TV is not.',
  },
  {
    file: 'lib/provenance/edge-class.ts',
    token: 'reply',
    phrases: [
      'such as message lineage or a reply reference',
      'it is not a reply, an outcome, a payment or a completed action',
    ],
    reason:
      'Names the reply-reference capability and denies that a queued message is a reply. Both are capability statements.',
  },
  {
    file: 'lib/provenance/edge-class.ts',
    token: 'payment',
    phrases: ['it is not a reply, an outcome, a payment or a completed action'],
    reason: 'The capability denial attached to every observed relationship.',
  },
  {
    file: 'lib/provenance/edge-class.ts',
    token: 'succeeded',
    phrases: ['not that anything succeeded'],
    reason: 'The capability denial attached to every verified relationship.',
  },
  {
    file: 'lib/api/observation.ts',
    token: 'reply',
    phrases: [
      'it is not a reply, an outcome, a payment or a completed action',
      "field: 'reply_reference', name: 'reply reference'",
    ],
    reason:
      'Denies that a queued message is a reply, and names the reply-reference capability exactly as the capability contract keys it. The capability is reported with its state and reason code, never as a value.',
  },
  {
    file: 'lib/api/observation.ts',
    token: 'payment',
    phrases: ['it is not a reply, an outcome, a payment or a completed action'],
    reason: 'The capability denial that travels with every Observation.',
  },
  {
    file: 'components/home/CapabilityLimitations.tsx',
    token: 'reply',
    phrases: ['the source exposes no reply reference, so no exchange is reconstructed as a conversation'],
    reason:
      'States that the reply-reference capability is absent, which is exactly what the captured capability contract records.',
  },
  {
    file: 'components/home/CapabilityLimitations.tsx',
    token: 'conversation',
    phrases: ['the source exposes no reply reference, so no exchange is reconstructed as a conversation'],
    reason: 'Denies that queued messages are assembled into a conversation.',
  },
  {
    file: 'components/home/CapabilityLimitations.tsx',
    token: 'led to',
    phrases: ['nothing here claims one message led to another'],
    reason: 'The required denial of causality between messages.',
  },
  {
    file: 'lib/explanation/model.ts',
    token: 'retry',
    phrases: ['nothing here calls a repeat a retry or a correction of an earlier attempt'],
    reason:
      'The required denial for a repeated directed pair. The source exposes no outcome, so a repeat cannot be reported as a retry.',
  },
  {
    file: 'lib/api/signals.ts',
    token: 'failed',
    phrases: ['neither is a failed read'],
    reason: 'Separates a comparison of two measured zeros from a read that did not complete.',
  },
  {
    file: 'components/states/ErrorState.tsx',
    token: 'failure',
    phrases: ['a failure is never converted into zero'],
    reason: 'States that a failed read is not an observation of zero.',
  },
  {
    file: 'components/status/MonitorStateBadge.tsx',
    token: 'failure',
    phrases: ['quiet is a result, not a failure'],
    reason: 'Separates a quiet monitor result from a failed check.',
  },
  {
    file: 'components/states/EmptyState.tsx',
    token: 'failed',
    phrases: ['not because a read failed'],
    reason: 'Separates an empty verified collection from a failed read.',
  },
  {
    file: 'lib/api/result.ts',
    token: 'failure',
    phrases: ['any other failure'],
    reason: 'Names the catch-all read outcome, not an observed network fact.',
  },
  {
    file: 'components/states/UnavailableState.tsx',
    token: 'failed',
    phrases: ['distinct from a failed read'],
    reason: 'Separates an unavailable channel from a failed read.',
  },
];
