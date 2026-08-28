import { describe, expect, it } from 'vitest';

import { LANGUAGE_ALLOWLIST } from '@/lib/language/allowlist.ts';
import {
  CAPABILITY_TOKENS,
  COMPOSITE_TOKENS,
  FORBIDDEN_SCHEMA_FRAGMENTS,
  JUDGMENT_TOKENS,
  SUPERLATIVE_PHRASES,
} from '@/lib/language/vocabulary.ts';
import { EDGE_CLASSES } from '@/lib/provenance/edge-class.ts';
import { INTEGRITY_LANGUAGE, RECOMPUTE_MEANING } from '@/lib/provenance/integrity.ts';

describe('product-language vocabulary', () => {
  it('covers every prohibition named in the cross-cutting gate', () => {
    const all = [...JUDGMENT_TOKENS, ...COMPOSITE_TOKENS, ...SUPERLATIVE_PHRASES];
    for (const required of ['rating', 'tier', 'ranking', 'trust', 'leaderboard', 'heat index']) {
      expect(all.some((token) => token.includes(required))).toBe(true);
    }
  });

  it('treats reply, outcome, payment, latency and intent as capability vocabulary', () => {
    for (const required of ['reply', 'payment', 'latency', 'intent']) {
      expect(CAPABILITY_TOKENS.some((token) => token.includes(required))).toBe(true);
    }
  });

  it('rules the judgment fragments out of public schemas', () => {
    for (const required of ['rating', 'rank', 'tier', 'score', 'trust', 'heat']) {
      expect(FORBIDDEN_SCHEMA_FRAGMENTS).toContain(required);
    }
  });
});

describe('language allowlist', () => {
  it('gives every entry a reason', () => {
    for (const entry of LANGUAGE_ALLOWLIST) {
      expect(entry.reason.length).toBeGreaterThan(10);
    }
  });

  it('covers only tokens the gate actually prohibits', () => {
    const known = new Set([
      ...JUDGMENT_TOKENS,
      ...COMPOSITE_TOKENS,
      ...SUPERLATIVE_PHRASES,
      ...CAPABILITY_TOKENS,
    ]);
    for (const entry of LANGUAGE_ALLOWLIST) {
      expect(known.has(entry.token)).toBe(true);
    }
  });

  it('keeps every allowed phrase lowercase so matching is exact', () => {
    for (const entry of LANGUAGE_ALLOWLIST) {
      for (const phrase of entry.phrases) {
        expect(phrase).toBe(phrase.toLowerCase());
      }
    }
  });
});

describe('non-negotiable contract language', () => {
  it('denies Vara endorsement wherever integrity is claimed', () => {
    expect(INTEGRITY_LANGUAGE.doesNotProve).toContain('not an endorsement by Vara');
  });

  it('names the external trust anchor', () => {
    expect(INTEGRITY_LANGUAGE.trustAnchor).toContain('obtained outside the Publication');
  });

  it('states what a recompute match does not prove', () => {
    expect(RECOMPUTE_MEANING.doesNotProve).toContain('proves nothing');
  });

  it('never lets a context relationship claim causality', () => {
    expect(EDGE_CLASSES.context.boundary).toContain('not causality');
    expect(EDGE_CLASSES.context.meaning).not.toContain('caused');
  });

  it('states that a queued message is not an outcome', () => {
    expect(EDGE_CLASSES.observed.boundary).toContain('not a reply');
  });
});
