import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CoveragePage from '@/app/coverage/page.tsx';
import HomePage from '@/app/page.tsx';
import { HOME_OVERVIEW_SELECTION } from '@/lib/home/overview.ts';

/**
 * The rendered surfaces against a real read interface.
 *
 * Every other test in this package answers from a fixture. This one does not:
 * it renders the real page components against a running T09 `aan serve`, over
 * real HTTP, with no `fetch` double installed. It exists because a fixture can
 * only prove that the reader survives the shape the fixture was written in, and
 * the shape that matters is the one the interface actually sends.
 *
 * It is opt-in. Set `AAN_LIVE_READ_BASE_URL` to a running interface and run
 * `pnpm test:live`. With the variable unset, every case here is skipped, so the
 * default suite stays hermetic and nothing here is ever presented as a fixture
 * result.
 *
 * A Publication served here is a real signed Publication read from disk. It is
 * not evidence about the live Vara network unless the Publication under it was
 * captured from one, which is a fact about the operator's deployment and not
 * about this test.
 */

const baseUrl = process.env.AAN_LIVE_READ_BASE_URL;
const live = baseUrl === undefined || baseUrl === '' ? describe.skip : describe;

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

/**
 * The most tiles Home may render, whatever the Publication carries.
 *
 * The declared overview selection, plus the three registry-snapshot
 * concentration measures and the registered-application headline, which are
 * rendered by their own components and are not part of the selection.
 */
const HOME_TILE_BOUND = HOME_OVERVIEW_SELECTION.length + 3 + 1;

/** How many signals the running interface actually returned. */
async function publishedSignalCount(): Promise<number> {
  const response = await fetch(String(baseUrl) + '/v1/coverage');
  const body = await response.json() as {
    readonly data: { readonly coverage_signals: readonly unknown[] };
  };
  return body.data.coverage_signals.length;
}

live('rendered against a real read interface', () => {
  beforeEach(() => {
    vi.stubEnv('AAN_API_BASE_URL', baseUrl as string);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders home without a contract mismatch', async () => {
    const { container } = render(await HomePage({ searchParams: search() }));
    expect(container.textContent).not.toContain('contract_mismatch');
    expect(container.textContent).not.toContain('Signals not read');
    expect(container.textContent).not.toContain('No Publication selected');
    expect(container.textContent).toContain('Evidence published through');
  });

  it('renders coverage without a contract mismatch', async () => {
    const { container } = render(await CoveragePage({ searchParams: search() }));
    expect(container.textContent).not.toContain('contract_mismatch');
    expect(container.textContent).not.toContain('Coverage not read');
    expect(container.textContent).toContain('The capability contract');
  });

  it('renders a measured signal and a signal with no measurement, side by side', async () => {
    const { container } = render(await CoveragePage({ searchParams: search() }));
    expect(container.textContent).toContain('No measurement');
    expect(container.textContent).toContain('This Publication carries no measurement for');
    expect(container.textContent).toContain('That is not a zero');
    const measures = container.querySelectorAll('li.measure .num');
    expect(measures.length).toBeGreaterThan(0);
  });

  it('names the lens on every signal the interface returned', async () => {
    const { container } = render(await CoveragePage({ searchParams: search() }));
    const breakdowns = [...container.querySelectorAll('.proof-block.dev-only dl .kv dd')];
    expect(breakdowns.length).toBeGreaterThan(0);
    for (const entry of breakdowns) {
      expect(entry.textContent ?? '').not.toBe('');
    }
    expect(container.textContent).toContain('Every observation in the window');
    expect(container.textContent).toContain('The registry at the capture cutoff');
  });

  it('separates two lenses of one metric so neither reads as the total', async () => {
    const { container } = render(await CoveragePage({ searchParams: search() }));
    // The real Publication carries `lifecycle_applications` once per declared
    // lifecycle status and `queued_message_observations` once per upstream
    // origin, so both are cases where an unlabelled tile would repeat itself.
    expect(container.textContent).toContain('Declared lifecycle status');
    expect(container.textContent).toContain('Upstream origin');
    expect(container.textContent).toContain('narrower lens');
  });

  /**
   * The defect this holds closed: Home rendered every complete-account signal
   * of four families, which on this Publication is dozens of tiles at
   * normal-user density. Home is now a declared selection, so the number of
   * tiles is a property of this package rather than of the Publication.
   */
  it('bounds home to the declared overview, however many signals exist', async () => {
    const published = await publishedSignalCount();
    expect(published).toBeGreaterThan(HOME_TILE_BOUND);

    const { container } = render(await HomePage({ searchParams: search() }));
    expect(container.querySelectorAll('li.measure').length).toBeLessThanOrEqual(HOME_TILE_BOUND);
  });

  it('bounds home the same way for a developer as for a normal reader', async () => {
    const normal = render(await HomePage({ searchParams: search() }));
    const developer = render(await HomePage({ searchParams: search({ view: 'developer' }) }));
    const series = (container: HTMLElement) =>
      [...container.querySelectorAll('[data-signal-series]')]
        .map((node) => node.getAttribute('data-signal-series'));

    expect(series(normal.container).length).toBeGreaterThan(0);
    expect(series(normal.container)).toEqual(series(developer.container));
    expect(developer.container.querySelectorAll('li.measure').length)
      .toBeLessThanOrEqual(HOME_TILE_BOUND);
  });

  it('keeps coverage complete and unbounded, with one tile per published signal', async () => {
    const published = await publishedSignalCount();
    const { container } = render(await CoveragePage({ searchParams: search() }));
    expect(container.querySelectorAll('li.measure').length).toBe(published);
    expect(published).toBeGreaterThan(HOME_TILE_BOUND);
  });

  it('reads the raw total on home rather than a narrower lens of it', async () => {
    const { container } = render(await HomePage({ searchParams: search() }));
    const tiles = [...container.querySelectorAll('li.measure .name')]
      .map((node) => node.textContent ?? '');
    const queued = tiles.filter((name) => name.startsWith('Queued-message observations'));
    expect(queued.length).toBeLessThanOrEqual(1);
    for (const name of queued) {
      expect(name).not.toContain('Upstream origin');
      expect(name).not.toContain('Declared owners');
    }
  });
});
