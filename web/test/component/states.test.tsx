import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  EmptyState,
  ErrorState,
  StaleMonitorState,
} from '@/components/states/index.ts';
import { fixtureWindows } from '@/test/fixtures/publications/envelope.ts';

const WINDOW = fixtureWindows.current;

describe('shared states are distinguishable', () => {
  it('a failed read withholds counts instead of showing zero', () => {
    render(<ErrorState />);
    expect(screen.getByText('Counts withheld')).toBeDefined();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('empty names the collection and the window, and is not an error', () => {
    const { container } = render(
      <EmptyState windowStart={WINDOW.start} windowEnd={WINDOW.end} />,
    );
    expect(screen.getByText(/contains no observations inside the selected window/)).toBeDefined();
    expect(container.querySelector('[data-tone="withheld"]')).toBeNull();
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
});
