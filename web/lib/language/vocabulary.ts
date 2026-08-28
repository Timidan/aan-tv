/**
 * The product-language gate's vocabulary.
 *
 * AAN-TV observes, explains and proves. It does not judge. That decision has to
 * be enforceable, not merely stated, so the words it rules out live here and
 * `scripts/check-product-language.ts` fails the build when one appears without
 * a reviewed allowance.
 */

/**
 * Judgment vocabulary. There is no supported use of these words as product
 * language: AAN-TV publishes no score, tier, rating, ranking, trust label,
 * capability judgment or recommendation, and no composite figure.
 *
 * They may still appear inside a sentence that denies them, which is what the
 * allowlist is for.
 */
export const JUDGMENT_TOKENS: readonly string[] = [
  'rating',
  'ratings',
  'rank',
  'ranks',
  'ranked',
  'ranking',
  'rankings',
  'tier',
  'tiers',
  'score',
  'scores',
  'scored',
  'scoring',
  'trust',
  'trusts',
  'trusted',
  'trustworthy',
  'reputation',
  'leaderboard',
  'leaderboards',
  'winner',
  'winners',
  'best',
  'certified',
  'certification',
  'endorsement',
  'endorsed',
  'endorses',
  'recommend',
  'recommends',
  'recommended',
  'recommendation',
  'recommendations',
  'grade',
  'graded',
  'badge',
  'badges',
];

/** Composite-figure vocabulary. The five signal families are never collapsed. */
export const COMPOSITE_TOKENS: readonly string[] = [
  'heat index',
  'heat-index',
  'heatindex',
  'composite score',
  'overall score',
  'index score',
];

/**
 * Superlative framing. A directory of the complete registered network has no
 * top and no best, so this framing cannot describe it honestly.
 */
export const SUPERLATIVE_PHRASES: readonly string[] = [
  'top agent',
  'top agents',
  'best agent',
  'best agents',
  'most active agent',
  'top performing',
  'top-performing',
  'highest ranked',
  'highest-ranked',
];

/**
 * Capability vocabulary.
 *
 * The captured source exposes queued-message edges. It does not expose replies,
 * outcomes, errors, payments, latency or causality, so these words may only
 * appear where a capability state or a limitation is named in the same breath.
 *
 * `method` is deliberately absent. In this repository Method is a first-class
 * product noun: the versioned rules for coverage, normalization, aggregation,
 * trace construction and explanation. The interaction `method` field the PRD
 * warns about only ever reaches a surface through the capability contract,
 * which the schema check below covers.
 */
export const CAPABILITY_TOKENS: readonly string[] = [
  'reply',
  'replies',
  'replied',
  'answered',
  'response to',
  'succeeded',
  'successful',
  'success',
  'failure',
  'failed',
  'payment',
  'payments',
  'paid',
  'latency',
  'intent',
  'intended',
  'conversation',
  'retry',
  'retried',
  'caused',
  'causes',
  'causing',
  'led to',
  'because of',
  'as a result of',
];

/**
 * Field-name fragments that must not appear in a public schema.
 *
 * A schema is checked separately from prose: a field named `score` is a product
 * decision regardless of the sentence around it.
 */
export const FORBIDDEN_SCHEMA_FRAGMENTS: readonly string[] = [
  'rating',
  'rank',
  'tier',
  'score',
  'trust',
  'reputation',
  'heat',
  'leaderboard',
  'grade',
  'badge',
  'recommend',
  'certif',
];

/**
 * Literal shapes that must never be written into a rendered surface.
 *
 * Every identifier, digest and timestamp a page shows is read at request time.
 * A literal of one of these shapes in `app/`, `components/` or `lib/` is a
 * sample value on a surface that claims to show live evidence.
 */
export const FABRICATED_VALUE_PATTERNS: readonly { name: string; pattern: RegExp }[] = [
  { name: 'Publication identifier', pattern: /\bpub_[a-f0-9]{64}\b/g },
  {
    name: 'evidence identifier',
    pattern: /\b(?:obs|trace|cluster|explanation|window|evidence|claim|sentence|limitation|signal|actor|message|edge)_[a-f0-9]{64}\b/g,
  },
  { name: 'SHA-256 digest', pattern: /\b[a-f0-9]{64}\b/g },
  { name: 'program address', pattern: /\b0x[a-f0-9]{64}\b/g },
  { name: 'ISO-8601 timestamp', pattern: /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/g },
];

/** Nouns that turn a nearby number into a claim about the network. */
export const COUNT_NOUNS: readonly string[] = [
  'agents',
  'applications',
  'observations',
  'programs',
  'owners',
  'messages',
  'interactions',
  'participants',
  'traces',
  'clusters',
];
