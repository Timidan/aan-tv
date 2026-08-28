import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  EmptyState,
  ErrorState,
  QuietState,
  StaleMonitorState,
  UnavailableState,
  WithheldState,
} from '@/components/states/index.ts';
import { unavailable } from '@/lib/api/result.ts';
import { fixtureWindows } from '@/test/fixtures/publications/envelope.ts';

const WINDOW = fixtureWindows.current;

describe('shared states are distinguishable', () => {
  it('a failed read withholds counts instead of showing zero', () => {
    render(<ErrorState />);
    expect(screen.getByText('Counts withheld')).toBeDefined();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('quiet shows a measured zero and scopes it to the window', () => {
    render(<QuietState windowStart={WINDOW.start} windowEnd={WINDOW.end} />);
    expect(screen.getByText('0')).toBeDefined();
    expect(screen.getByText(/Measured in this window/)).toBeDefined();
    expect(screen.getByText(/not a claim of all-time inactivity/)).toBeDefined();
  });

  it('quiet is stated as a result rather than a fault', () => {
    const { container } = render(
      <QuietState windowStart={WINDOW.start} windowEnd={WINDOW.end} />,
    );
    expect(container.querySelector('[data-tone="withheld"]')).toBeNull();
  });

  it('empty names the collection and the window, and is not an error', () => {
    const { container } = render(
      <EmptyState windowStart={WINDOW.start} windowEnd={WINDOW.end} />,
    );
    expect(screen.getByText(/contains no observations inside the selected window/)).toBeDefined();
    expect(container.querySelector('[data-tone="withheld"]')).toBeNull();
  });

  it('unavailable shows no number in place of a missing measurement', () => {
    const { container } = render(
      <UnavailableState result={unavailable('unexpected', 'detail for an operator')} />,
    );
    const article = container.querySelector('article');
    expect(article).not.toBeNull();
    expect(within(article as HTMLElement).queryByText('0')).toBeNull();
    expect(screen.getByText(/never converted into a zero/)).toBeDefined();
  });

  it('withheld evidence renders nothing from the publication', () => {
    render(<WithheldState />);
    expect(screen.getByText('Evidence withheld')).toBeDefined();
    expect(screen.getByText(/No publication ID · no window · no claims/)).toBeDefined();
  });

  it('a stale monitor does not make evidence stale', () => {
    render(
      <StaleMonitorState
        observedAt="2026-08-27T11:04:38.512Z"
        ageMs={3_600_000}
        maxAgeMs={900_000}
      />,
    );
    expect(screen.getByText(/Published evidence is unchanged/)).toBeDefined();
    expect(screen.getByText(/Operational clock only/)).toBeDefined();
  });

  it('gives each state its own heading', () => {
    const headings = [
      render(<ErrorState />),
      render(<QuietState windowStart={WINDOW.start} windowEnd={WINDOW.end} />),
      render(<EmptyState />),
      render(<WithheldState />),
    ].map((view) => view.container.querySelector('h3')?.textContent);

    expect(new Set(headings).size).toBe(headings.length);
  });

  it('marks tone with a data attribute as well as a border colour', () => {
    const { container } = render(<WithheldState />);
    expect(container.querySelector('[data-tone="withheld"]')).not.toBeNull();
  });
});
