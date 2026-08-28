import { describe, expect, it } from 'vitest';

import { parseCoverage } from '@/lib/api/developer.ts';
import {
  homeOverviewEntries,
  homeOverviewSignals,
  HOME_OVERVIEW_FAMILIES,
  HOME_OVERVIEW_SELECTION,
  type HomeOverviewEntry,
} from '@/lib/home/overview.ts';
import { isTotalLens, type Signal } from '@/lib/api/signals.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';

/**
 * The Home overview selection.
 *
 * Home is not the coverage table. It names a fixed set of signals by family,
 * metric, window and full lens before any value is read, so the same series
 * appear on every render of every Publication, and a Publication that carries
 * more signals does not put more tiles on the page.
 *
 * The two things this file exists to stop: a selected series being satisfied by
 * a narrower lens of the same metric, and a selected series being satisfied by
 * the previous window of the same metric. Either would put a different fact on
 * the page under the name of the one that was chosen.
 */

const signals = parseCoverage(fixtureCoverage()).signals;

function key(entry: HomeOverviewEntry): string {
  const lens = entry.lens;
  const qualifier = lens.origin ?? lens.relation ?? lens.lifecycleStatus ?? '';
  return [entry.family, entry.metric, entry.windowKind, lens.kind, qualifier].join('|');
}

describe('the declared selection', () => {
  it('names each series once', () => {
    const keys = HOME_OVERVIEW_SELECTION.map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('names a complete-account lens on every entry, never a narrower one', () => {
    for (const entry of HOME_OVERVIEW_SELECTION) {
      expect(isTotalLens({
        kind: entry.lens.kind,
        origin: entry.lens.origin ?? null,
        relation: entry.lens.relation ?? null,
        lifecycleStatus: entry.lens.lifecycleStatus ?? null,
      })).toBe(true);
    }
  });

  it('names no previous window, because Home states the current one', () => {
    for (const entry of HOME_OVERVIEW_SELECTION) {
      expect(entry.windowKind).not.toBe('previous');
    }
  });

  it('covers exactly the families Home shows, in the declared order', () => {
    expect([...new Set(HOME_OVERVIEW_SELECTION.map((entry) => entry.family))])
      .toEqual([...HOME_OVERVIEW_FAMILIES]);
  });

  it('partitions the selection across those families with nothing left over', () => {
    const perFamily = HOME_OVERVIEW_FAMILIES
      .flatMap((family) => [...homeOverviewEntries(family)]);
    expect(perFamily.length).toBe(HOME_OVERVIEW_SELECTION.length);
  });
});

describe('resolving the selection against a Publication', () => {
  it('resolves a selected series to the record the contract names', () => {
    const resolved = homeOverviewSignals(signals, 'activity');
    const queued = resolved.find((signal) => signal.metric === 'queued_message_observations');
    expect(queued).toBeDefined();
    expect(queued?.lens.kind).toBe('raw');
    expect(queued?.windowKind).toBe('current');
  });

  it('never returns a signal the selection did not name', () => {
    const named = new Set(HOME_OVERVIEW_SELECTION.map(key));
    for (const family of HOME_OVERVIEW_FAMILIES) {
      for (const signal of homeOverviewSignals(signals, family)) {
        const qualifier = signal.lens.origin ?? signal.lens.relation
          ?? signal.lens.lifecycleStatus ?? '';
        expect(named).toContain(
          [signal.family, signal.metric, signal.windowKind, signal.lens.kind, qualifier].join('|'),
        );
      }
    }
  });

  it('will not accept a narrower lens in place of a selected series', () => {
    // The Publication still carries `queued_message_observations` in the
    // current window, under an upstream origin and a declared-owner relation.
    // Neither is the complete count, so neither may stand in for it.
    const withoutTotal = signals.filter((signal) =>
      !(signal.metric === 'queued_message_observations'
        && signal.windowKind === 'current'
        && signal.lens.kind === 'raw'));
    expect(withoutTotal.some((signal) =>
      signal.metric === 'queued_message_observations' && signal.windowKind === 'current')).toBe(true);

    const resolved = homeOverviewSignals(withoutTotal, 'activity');
    expect(resolved.some((signal) => signal.metric === 'queued_message_observations')).toBe(false);
  });

  it('will not accept the previous window in place of a selected series', () => {
    const withoutCurrent = signals.filter((signal) =>
      !(signal.metric === 'distinct_actor_participants' && signal.windowKind === 'current'));
    expect(withoutCurrent.some((signal) =>
      signal.metric === 'distinct_actor_participants' && signal.windowKind === 'previous')).toBe(true);

    const resolved = homeOverviewSignals(withoutCurrent, 'activity');
    expect(resolved.some((signal) => signal.metric === 'distinct_actor_participants')).toBe(false);
  });

  it('leaves a series this Publication does not carry absent rather than zero', () => {
    const resolved = homeOverviewSignals([] as readonly Signal[], 'activity');
    expect(resolved).toEqual([]);
  });

  it('resolves at most one signal per declared entry', () => {
    for (const family of HOME_OVERVIEW_FAMILIES) {
      expect(homeOverviewSignals(signals, family).length)
        .toBeLessThanOrEqual(homeOverviewEntries(family).length);
    }
  });
});
