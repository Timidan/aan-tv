import { describe, expect, it } from 'vitest';

import { shortenDigest, shortenIdentifier } from '@/lib/format/identifier.ts';
import {
  DIGIT_GROUP_SEPARATOR,
  formatBytes,
  formatCount,
  measured,
  unavailableMeasure,
} from '@/lib/format/measure.ts';
import { describeDuration, monitorFreshness } from '@/lib/format/time.ts';

describe('identifier shortening', () => {
  it('keeps the prefix so the kind of identifier stays legible', () => {
    const short = shortenIdentifier('pub_' + 'a'.repeat(64));
    expect(short.display.startsWith('pub_aaaaaaaa')).toBe(true);
    expect(short.shortened).toBe(true);
  });

  it('always preserves the full value', () => {
    const value = 'obs_' + 'c'.repeat(64);
    expect(shortenIdentifier(value).full).toBe(value);
  });

  it('leaves a short value untouched', () => {
    const short = shortenIdentifier('attempt-1');
    expect(short.display).toBe('attempt-1');
    expect(short.shortened).toBe(false);
  });

  it('shortens a bare digest', () => {
    const short = shortenDigest('f'.repeat(64));
    expect(short.display).toContain('…');
    expect(short.full).toHaveLength(64);
  });
});

describe('measures', () => {
  it('separates a measured value from an unavailable one', () => {
    expect(measured(0, 'current window').state).toBe('measured');
    expect(unavailableMeasure('outside_capture_contract', 'Not captured.').state)
      .toBe('unavailable');
  });

  it('groups digits with the one declared separator', () => {
    // The separator is a product decision, so the test names the code point
    // rather than a character that is easy to confuse with a plain space.
    expect(DIGIT_GROUP_SEPARATOR).toBe(' ');
    expect(DIGIT_GROUP_SEPARATOR.codePointAt(0)).toBe(0x202f);

    const sep = DIGIT_GROUP_SEPARATOR;
    expect(formatCount(1234567)).toBe('1' + sep + '234' + sep + '567');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(97)).toBe('97');
    expect(formatCount(-1000)).toBe('-1' + sep + '000');
  });

  it('never groups with an ordinary space, which would let a count wrap', () => {
    expect(formatCount(1234567)).not.toContain(' ');
    expect(formatCount(1234567)).not.toContain(',');
  });

  it('does not depend on the machine locale', () => {
    // `toLocaleString` is what this deliberately avoids: on a machine with a
    // comma or period grouping locale it would produce a different Publication
    // rendering for the same value.
    expect(formatCount(1234567)).not.toBe((1234567).toLocaleString('en-US'));
    expect(formatCount(1234567)).not.toBe((1234567).toLocaleString('de-DE'));
  });

  it('keeps the unit outside the grouped digits', () => {
    expect(formatBytes(1024).endsWith(' bytes')).toBe(true);
  });
});

describe('monitor freshness', () => {
  const observedAt = '2026-08-27T11:00:00.000Z';

  it('reports a recent document as reporting', () => {
    const result = monitorFreshness(observedAt, new Date('2026-08-27T11:05:00.000Z'), 900_000);
    expect(result.state).toBe('reporting');
  });

  it('reports an old document as stale', () => {
    const result = monitorFreshness(observedAt, new Date('2026-08-27T12:00:00.000Z'), 900_000);
    expect(result.state).toBe('stale');
    if (result.state === 'stale') expect(result.ageMs).toBe(3_600_000);
  });

  it('never reports a negative age', () => {
    const result = monitorFreshness(observedAt, new Date('2026-08-27T10:00:00.000Z'), 900_000);
    expect(result.state).toBe('reporting');
    if (result.state === 'reporting') expect(result.ageMs).toBe(0);
  });

  it('says unknown rather than guessing at an unparsable timestamp', () => {
    expect(monitorFreshness('not-a-time', new Date(), 900_000).state).toBe('unknown');
  });

  it('describes durations in whole units', () => {
    expect(describeDuration(1000)).toBe('1 second');
    expect(describeDuration(120_000)).toBe('2 minutes');
    expect(describeDuration(7_200_000)).toBe('2 hours');
    expect(describeDuration(259_200_000)).toBe('3 days');
  });
});
