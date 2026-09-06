import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProgramExpression } from '@/components/program/ProgramDossier.tsx';
import { SignalFamilyPanel } from '@/components/home/SignalFamilyPanel.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';

/**
 * Lens labels on rendered signals.
 *
 * `GET /v1/coverage` publishes the same metric in the same window several times
 * over, once per lens. Two of those on one surface with the same name would
 * read as one figure printed twice, so every specialized signal says which set
 * it counted and the total is never quietly replaced by a subset.
 */

const coverage = parseCoverage(fixtureCoverage());

describe('signal family panel', () => {
  it('names the lens on every signal that measures a narrower set', () => {
    const { container } = render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    expect(container.textContent).toContain('Upstream origin wallet initiated');
    expect(container.textContent).toContain('Declared owners different');
  });

  it('separates two lifecycle lenses of one metric', () => {
    const { container } = render(
      <SignalFamilyPanel
        family="population"
        signals={coverage.signals}
        scopeLabel="At the capture cutoff"
      />,
    );
    expect(container.textContent).toContain('Declared lifecycle status Live');
    expect(container.textContent).toContain('Declared lifecycle status Building');
  });

  it('says a narrower lens exists rather than dropping it without a word', () => {
    const { container } = render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    expect(container.textContent).toContain('narrower lens');
  });

  it('orders the complete panel by metric, lens and window, never by value', () => {
    const { container } = render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    const rendered = Array.from(container.querySelectorAll('.measure[data-signal-series]'))
      .map((tile) => coverage.signals.find((signal) =>
        signal.seriesId === tile.getAttribute('data-signal-series')))
      .filter((signal) => signal !== undefined)
      .map((signal) => signal.metric + '|' + signal.lens.kind + '|' + signal.windowKind);
    // Two grids, totals then narrower lenses; each is sorted on its own.
    const totals = rendered.slice(0, container.querySelectorAll('.measures')[0]?.children.length ?? 0);
    expect(totals).toEqual([...totals].sort());
  });

  it('lists every signal in the family with its lens at developer density', () => {
    const { container } = render(
      <SignalFamilyPanel family="activity" signals={coverage.signals} scopeLabel="Current window" />,
    );
    const breakdown = container.querySelector('.proof-block.dev-only');
    expect(breakdown?.textContent).toContain('Every observation in the window');
    expect(breakdown?.textContent).toContain('Upstream origin wallet initiated');
  });
});

describe('unavailable signal copy', () => {
  it('says the Publication carries no measurement rather than naming a cause it cannot know', () => {
    const { container } = render(
      <SignalFamilyPanel
        family="connectivity"
        signals={coverage.signals}
        scopeLabel="Current window"
      />,
    );
    expect(container.textContent).toContain('No measurement for largest component share');
    expect(container.textContent).toContain('That is not a zero');
    expect(container.textContent).toContain('zero_participating_application_denominator');
    expect(container.textContent).not.toContain(
      'This channel is outside the capture contract',
    );
  });

  it('adds the capture-contract sentence only where the reason code says so', () => {
    const { container } = render(
      <SignalFamilyPanel
        family="expression"
        signals={coverage.signals}
        scopeLabel="Current window"
      />,
    );
    expect(container.textContent).toContain('The capture contract does not cover this channel');
    expect(container.textContent).toContain('expression_source_not_in_capture_contract');
  });
});

describe('program expression', () => {
  it('keeps a measured expression signal measured instead of asserting it is absent', () => {
    const measured = coverage.signals.map((signal) =>
      signal.family === 'expression'
        ? { ...signal, state: 'measured' as const, measure: { kind: 'count' as const, value: 7 } }
        : signal);
    const { container } = render(<ProgramExpression signals={measured} />);
    expect(container.textContent).toContain('7');
    expect(container.textContent).not.toContain('No measurement');
  });

  it('names the lens on each expression signal', () => {
    const { container } = render(<ProgramExpression signals={coverage.signals} />);
    expect(container.textContent).toContain('Every observation in the window');
  });
});
