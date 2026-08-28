import { describe, expect, it } from 'vitest';

import { ContractError } from '@/lib/api/narrow.ts';
import {
  countedAccounting,
  findSignal,
  parseSignal,
  signalLensLabel,
  RAW_LENS,
  REGISTRY_SNAPSHOT_LENS,
} from '@/lib/api/signals.ts';
import {
  fixtureCountSignal,
  fixtureUnavailableSignal,
} from '@/test/fixtures/publications/records.ts';

/**
 * The signal contract, read the way the interface actually publishes it.
 *
 * `GET /v1/coverage` returns the complete immutable signal array: measured and
 * unavailable records together, several of them sharing a metric and window and
 * separated only by their lens. Every case below is one the real response
 * carries and the previous reader could not survive.
 */

describe('signal accounting', () => {
  it('reads null accounting on an unavailable signal without turning it into a number', () => {
    const signal = parseSignal(
      fixtureUnavailableSignal('expression', 'chat_messages'),
      'signal',
    );
    expect(signal.derivation.candidateCount).toBeNull();
    expect(signal.derivation.includedCount).toBeNull();
    expect(signal.derivation.exclusions).toEqual([]);
  });

  it('keeps integer accounting on a measured signal', () => {
    const signal = parseSignal(
      fixtureCountSignal('activity', 'queued_message_observations', 3, 'current', 5),
      'signal',
    );
    expect(signal.derivation.candidateCount).toBe(5);
    expect(signal.derivation.includedCount).toBe(3);
  });

  it('rejects a measured signal whose accounting is null', () => {
    const malformed = {
      ...fixtureCountSignal('activity', 'queued_message_observations', 3, 'current'),
      accounting: { candidate_count: null, included_count: null, exclusions: [] },
    };
    expect(() => parseSignal(malformed, 'signal')).toThrow(ContractError);
  });

  it('rejects an unavailable signal whose accounting carries counts', () => {
    const malformed = {
      ...fixtureUnavailableSignal('expression', 'chat_messages'),
      accounting: { candidate_count: 3, included_count: 3, exclusions: [] },
    };
    expect(() => parseSignal(malformed, 'signal')).toThrow(ContractError);
  });

  it('offers no arithmetic for an unavailable signal, so a null is never subtracted', () => {
    const unavailable = parseSignal(
      fixtureUnavailableSignal('expression', 'chat_messages'),
      'signal',
    );
    const measured = parseSignal(
      fixtureCountSignal('activity', 'queued_message_observations', 3, 'current', 5),
      'signal',
    );
    expect(countedAccounting(unavailable)).toBeNull();
    expect(countedAccounting(measured)).toEqual({
      candidateCount: 5,
      includedCount: 3,
      excludedCount: 2,
    });
  });
});

describe('signal lens', () => {
  it('keeps the upstream origin the lens names', () => {
    const signal = parseSignal(
      fixtureCountSignal('activity', 'queued_message_observations', 1, 'current', 1, {
        kind: 'upstream_origin',
        origin: 'wallet_initiated',
      }),
      'signal',
    );
    expect(signal.lens.kind).toBe('upstream_origin');
    expect(signal.lens.origin).toBe('wallet_initiated');
    expect(signalLensLabel(signal.lens)).toContain('wallet initiated');
  });

  it('keeps the declared-owner relation the lens names', () => {
    const signal = parseSignal(
      fixtureCountSignal('activity', 'queued_message_observations', 1, 'current', 1, {
        kind: 'declared_owner_relation',
        relation: 'not_comparable',
      }),
      'signal',
    );
    expect(signal.lens.relation).toBe('not_comparable');
    expect(signalLensLabel(signal.lens)).toContain('not comparable');
  });

  it('keeps the lifecycle status the lens names', () => {
    const signal = parseSignal(
      fixtureCountSignal('population', 'lifecycle_applications', 5, 'snapshot', 5, {
        kind: 'registry_lifecycle',
        lifecycle_status: 'Live',
      }),
      'signal',
    );
    expect(signal.lens.lifecycleStatus).toBe('Live');
    expect(signalLensLabel(signal.lens)).toContain('Live');
  });

  it('gives two lenses of one metric different labels', () => {
    const building = parseSignal(
      fixtureCountSignal('population', 'lifecycle_applications', 10, 'snapshot', 10, {
        kind: 'registry_lifecycle',
        lifecycle_status: 'Building',
      }),
      'signal',
    );
    const live = parseSignal(
      fixtureCountSignal('population', 'lifecycle_applications', 5, 'snapshot', 5, {
        kind: 'registry_lifecycle',
        lifecycle_status: 'Live',
      }),
      'signal',
    );
    expect(signalLensLabel(building.lens)).not.toBe(signalLensLabel(live.lens));
  });
});

describe('single-signal lookup', () => {
  const lensed = [
    fixtureCountSignal('activity', 'queued_message_observations', 11, 'current', 11, {
      kind: 'declared_owner_relation',
      relation: 'same',
    }),
    fixtureCountSignal('activity', 'queued_message_observations', 22, 'current', 22, {
      kind: 'upstream_origin',
      origin: 'wallet_initiated',
    }),
    fixtureCountSignal('activity', 'queued_message_observations', 33, 'current', 33, {
      kind: 'raw',
    }),
  ].map((entry, index) => parseSignal(entry, 'signal[' + String(index) + ']'));

  it('returns the raw total rather than whichever lens is listed first', () => {
    const total = findSignal(lensed, {
      metric: 'queued_message_observations',
      windowKind: 'current',
      lens: RAW_LENS,
    });
    expect(total?.measure).toEqual({ kind: 'count', value: 33 });
  });

  it('returns the lens that was asked for', () => {
    const origin = findSignal(lensed, {
      metric: 'queued_message_observations',
      windowKind: 'current',
      lens: { kind: 'upstream_origin', origin: 'wallet_initiated' },
    });
    expect(origin?.measure).toEqual({ kind: 'count', value: 22 });
  });

  it('returns nothing when a query would match more than one signal', () => {
    const ambiguous = [
      ...lensed,
      parseSignal(
        fixtureCountSignal('activity', 'queued_message_observations', 44, 'current', 44, {
          kind: 'raw',
        }),
        'signal[3]',
      ),
    ];
    expect(findSignal(ambiguous, {
      metric: 'queued_message_observations',
      windowKind: 'current',
      lens: RAW_LENS,
    })).toBeNull();
  });

  it('returns nothing rather than a zero for a signal the Publication lacks', () => {
    expect(findSignal(lensed, {
      metric: 'not_a_metric',
      windowKind: 'snapshot',
      lens: REGISTRY_SNAPSHOT_LENS,
    })).toBeNull();
  });
});
