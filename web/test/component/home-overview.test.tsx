import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { signalsOfFamily } from '@/lib/api/signals.ts';
import { homeOverviewEntries, homeOverviewSignals } from '@/lib/home/overview.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';

/**
 * The two things the family panel is allowed to say.
 *
 * `complete` renders every signal the Publication carries in one family and
 * describes itself as exactly that. `overview` renders the fixed V1 selection,
 * which is a subset, and must not inherit the complete presentation's sentence
 * about it. A subset that called itself the whole family would be a false claim
 * made by a projection choice rather than by the evidence.
 */

const coverage = parseCoverage(fixtureCoverage());

function overview(family: 'activity' | 'momentum' | 'connectivity' | 'expression') {
  return render(
    <SignalFamilyPanel
      family={family}
      signals={coverage.signals}
      scopeLabel="Current window"
      presentation="overview"
    />,
  );
}

function complete(family: 'activity' | 'momentum' | 'connectivity' | 'expression') {
  return render(
    <SignalFamilyPanel family={family} signals={coverage.signals} scopeLabel="Current window" />,
  );
}

describe('the overview presentation', () => {
  it('renders only the signals the selection names', () => {
    const { container } = overview('activity');
    const selected = homeOverviewSignals(coverage.signals, 'activity');
    const rendered = [...container.querySelectorAll('[data-signal-series]')]
      .map((node) => node.getAttribute('data-signal-series'));
    expect(rendered).toEqual(selected.map((signal) => signal.seriesId));
  });

  it('renders fewer signals than the family carries', () => {
    const { container } = overview('activity');
    expect(container.querySelectorAll('li.measure').length)
      .toBeLessThan(signalsOfFamily(coverage.signals, 'activity').length);
  });

  it('renders no more signals than the selection declares', () => {
    for (const family of ['activity', 'momentum', 'connectivity', 'expression'] as const) {
      const { container } = overview(family);
      expect(container.querySelectorAll('li.measure').length)
        .toBeLessThanOrEqual(homeOverviewEntries(family).length);
    }
  });

  it('never calls the subset every signal in the family', () => {
    const { container } = overview('activity');
    expect(container.textContent).not.toContain('Every signal in this family');
  });

  it('says it is a selected V1 overview rather than the whole family', () => {
    const { container } = overview('activity');
    expect(container.textContent).toContain('V1 overview');
    expect(container.textContent).toContain('It is not the whole family');
  });

  it('states its own bound without carrying its own way out of it', () => {
    // One surface composes four of these panels. A link per panel printed the
    // same destination four times, which is repetition rather than a fact, so
    // the way to the complete record is stated once by the surface instead.
    const { container } = overview('activity');
    expect(container.querySelectorAll('a').length).toBe(0);
  });

  it('says an absent selected signal is absent rather than a zero', () => {
    const { container } = overview('connectivity');
    expect(container.textContent).toContain('absent here rather than shown as a zero');
  });

  it('does not offer narrower lenses it was not asked to show', () => {
    const { container } = overview('activity');
    expect(container.textContent).not.toContain('narrower lens');
    expect(container.textContent).not.toContain('Upstream origin');
  });

  it('keeps a signal with no measurement visible, with its recorded reason', () => {
    const { container } = overview('expression');
    expect(container.textContent).toContain('No measurement');
    expect(container.textContent).toContain('That is not a zero');
    expect(container.textContent).toContain('expression_source_not_in_capture_contract');
  });

  it('says so plainly when this Publication carries none of the selection', () => {
    const { container } = render(
      <SignalFamilyPanel
        family="activity"
        signals={[]}
        scopeLabel="Current window"
        presentation="overview"
      />,
    );
    expect(container.textContent).toContain('carries none of the signals the V1 overview names');
    expect(container.querySelectorAll('li.measure').length).toBe(0);
  });
});

describe('the complete presentation is unchanged', () => {
  it('still renders every signal in the family', () => {
    const { container } = complete('activity');
    expect(container.querySelectorAll('li.measure').length)
      .toBe(signalsOfFamily(coverage.signals, 'activity').length);
  });

  it('still describes its own inventory as every signal in the family', () => {
    const { container } = complete('activity');
    expect(container.textContent).toContain('Every signal in this family');
  });

  it('still names the narrower lenses and says how many there are', () => {
    const { container } = complete('activity');
    expect(container.textContent).toContain('narrower lens');
    expect(container.textContent).toContain('Upstream origin wallet initiated');
  });

  it('does not claim to be the V1 overview', () => {
    const { container } = complete('activity');
    expect(container.textContent).not.toContain('V1 overview');
  });
});
