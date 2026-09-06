import { describe, expect, it } from 'vitest';

import { percent } from '@/components/home/Distribution.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { parseProgramPage, registeredPrograms } from '@/lib/api/activity.ts';
import {
  countOf,
  coverageCompleteness,
  fieldStateCounts,
  lifecycleDeclarations,
  observedInteractions,
  observedParticipants,
  ownerComposition,
  registryField,
  windowComparisons,
} from '@/lib/home/dashboard.ts';
import { fixtureCoverage, fixturePrograms } from '@/test/fixtures/publications/records.ts';

/**
 * What the Control Room is allowed to draw.
 *
 * A shape is a claim, so these readings are held to the same rules the tiles
 * are: nothing is ordered by its value, nothing is combined across families,
 * a self-authored declaration is never returned as an observation, and a record
 * with no measurement never comes back as a zero.
 */

const signals = parseCoverage(fixtureCoverage()).signals;
const register = registeredPrograms(
  parseProgramPage({ items: fixturePrograms(), next_cursor: null }).items,
);

describe('declared lifecycle statuses', () => {
  it('reads its statuses from the Publication rather than from a list here', () => {
    const declarations = lifecycleDeclarations(signals);
    expect(declarations.length).toBeGreaterThan(0);
    for (const entry of declarations) expect(entry.status).not.toBe('');
  });

  it('keeps the order the Publication listed, so length is never a ranking', () => {
    const declarations = lifecycleDeclarations(signals);
    const published = signals
      .filter((signal) =>
        signal.metric === 'lifecycle_applications' && signal.lens.kind === 'registry_lifecycle')
      .map((signal) => signal.lens.lifecycleStatus);
    expect(declarations.map((entry) => entry.status)).toEqual(published);
  });

  it('returns nothing for a Publication that carries no declaration', () => {
    expect(lifecycleDeclarations([])).toEqual([]);
  });
});

describe('measured against unavailable', () => {
  it('counts every record on exactly one side', () => {
    const completeness = coverageCompleteness(signals);
    expect(completeness.total).toBe(signals.length);
    expect(completeness.measured + completeness.unavailable).toBe(signals.length);
    expect(completeness.unavailable).toBeGreaterThan(0);
  });

  it('counts an empty record set as nothing to draw rather than as a whole', () => {
    expect(coverageCompleteness([])).toEqual({ measured: 0, unavailable: 0, total: 0 });
  });
});

describe('the current window against the previous one', () => {
  it('carries both counted windows and the difference the record states', () => {
    const comparisons = windowComparisons(signals);
    expect(comparisons.length).toBeGreaterThan(0);
    for (const comparison of comparisons) {
      expect(Math.abs(comparison.current - comparison.previous))
        .toBe(Math.abs(comparison.absoluteDelta));
    }
  });

  it('draws only the comparisons the declared selection names', () => {
    const drawn = windowComparisons(signals).map((comparison) => comparison.metric);
    // The Publication also carries this metric through a narrower lens. A
    // narrower lens is a different set, and it must never be drawn as the pair.
    expect(drawn.filter((metric) => metric === 'queued_message_observations_change').length)
      .toBe(1);
  });
});

describe('declared-owner composition', () => {
  it('draws the two counted parts of the one published share', () => {
    const composition = ownerComposition(signals);
    expect(composition).not.toBeNull();
    expect(composition?.largestGroup).toBeLessThanOrEqual(composition?.registry ?? 0);
  });

  it('draws nothing when the Publication carries no share', () => {
    expect(ownerComposition([])).toBeNull();
  });
});

describe('the observed panels', () => {
  it('reads the complete-window total, never a narrower lens of it', () => {
    const interactions = observedInteractions(signals);
    expect(interactions?.lens.kind).toBe('raw');
    expect(interactions?.windowKind).toBe('current');
    expect(countOf(interactions)).not.toBeNull();
    expect(observedParticipants(signals)?.lens.kind).toBe('raw');
  });

  it('returns nothing rather than a zero when there is no measurement', () => {
    expect(countOf(observedInteractions([]))).toBeNull();
    expect(countOf(null)).toBeNull();
  });
});

describe('the registry field', () => {
  it('draws one cell per registered program, in the published order', () => {
    const cells = registryField(register);
    expect(cells.length).toBe(register.length);
    expect(cells.map((cell) => cell.programId))
      .toEqual(register.map((program) => program.programId));
  });

  it('keeps an application no observation names, as a measured state', () => {
    const cells = registryField(register);
    const quiet = cells.filter((cell) => cell.observed === 'none');
    expect(quiet.length).toBeGreaterThan(0);
    for (const cell of quiet) {
      expect(cell.current).toBe(0);
      expect(cell.previous).toBe(0);
    }
  });

  it('carries the self-authored status without turning it into a state', () => {
    for (const cell of registryField(register)) {
      expect(cell.lifecycleStatus).not.toBe('');
      expect(['current', 'previous_only', 'none']).toContain(cell.observed);
    }
  });

  it('accounts for every cell in exactly one state', () => {
    const cells = registryField(register);
    const counts = fieldStateCounts(cells);
    expect(counts.current + counts.previous_only + counts.none).toBe(cells.length);
  });

  it('draws an empty registry as an empty field, not as an error', () => {
    expect(registryField([])).toEqual([]);
    expect(fieldStateCounts([])).toEqual({ current: 0, previous_only: 0, none: 0 });
  });
});

describe('bar length', () => {
  it('never draws past the whole it was given', () => {
    expect(percent(5, 4)).toBe('100%');
    expect(percent(1, 4)).toBe('25%');
    expect(percent(0, 4)).toBe('0%');
  });

  it('draws nothing against a whole of none', () => {
    expect(percent(3, 0)).toBe('0%');
  });
});
