import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CoveragePage from '@/app/coverage/page.tsx';
import HomePage from '@/app/page.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { findSignal, REGISTRY_SNAPSHOT_LENS } from '@/lib/api/signals.ts';
import {
  homeOverviewSignals,
  HOME_OVERVIEW_FAMILIES,
  HOME_OVERVIEW_SELECTION,
} from '@/lib/home/overview.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';

/**
 * What Home shows, and what only `/coverage` shows.
 *
 * Home is a bounded overview of a declared selection. `/coverage` is the
 * complete immutable record. These are two different promises, and the tests
 * below hold both: Home cannot grow past its selection, and Coverage cannot
 * shrink below the whole signal array the Publication carries.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

const fixtureSignals = parseCoverage(fixtureCoverage()).signals;

/** Every signal this Publication resolves the Home selection to. */
const resolved = HOME_OVERVIEW_FAMILIES.flatMap((family) =>
  [...homeOverviewSignals(fixtureSignals, family)]);

/**
 * The three registry-snapshot concentration measures, plus the headline.
 *
 * Concentration is rendered by its own component against the registry snapshot
 * rather than through the overview selection, and the registered-application
 * headline is read from `/v1/network`. Both are outside the selection and both
 * are counted here, because the bound this file asserts is on the whole page.
 */
const CONCENTRATION_METRICS: readonly string[] = [
  'distinct_declared_owners',
  'maximum_declared_owner_group_applications',
  'maximum_declared_owner_group_share',
];
const CONCENTRATION_TILES = CONCENTRATION_METRICS.length;
const REGISTERED_APPLICATIONS_HEADLINE = 1;

const concentrationSeries = CONCENTRATION_METRICS
  .map((metric) =>
    findSignal(fixtureSignals, {
      metric,
      windowKind: 'snapshot',
      lens: REGISTRY_SNAPSHOT_LENS,
    }))
  .map((signal) => signal?.seriesId ?? '');

async function renderHome(params: Readonly<Record<string, string>> = {}) {
  stubReadInterface();
  return render(await HomePage({ searchParams: search(params) }));
}

async function renderCoverage(params: Readonly<Record<string, string>> = {}) {
  stubReadInterface();
  return render(await CoveragePage({ searchParams: search(params) }));
}

function seriesIds(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-signal-series]')]
    .map((node) => node.getAttribute('data-signal-series') ?? '');
}

function tileNames(container: HTMLElement): string[] {
  return [...container.querySelectorAll('li.measure .name')].map((node) => node.textContent ?? '');
}

describe('home renders the declared overview and no more', () => {
  it('renders no more tiles than the selection, the concentration and the headline', async () => {
    const { container } = await renderHome();
    const bound = HOME_OVERVIEW_SELECTION.length + CONCENTRATION_TILES
      + REGISTERED_APPLICATIONS_HEADLINE;
    expect(container.querySelectorAll('li.measure').length).toBeLessThanOrEqual(bound);
  });

  it('renders one tile for each selected series this Publication carries', async () => {
    const { container } = await renderHome();
    const rendered = new Set(seriesIds(container));
    expect(resolved.length).toBeGreaterThan(0);
    for (const signal of resolved) expect(rendered).toContain(signal.seriesId);
  });

  it('renders no signal tile the selection did not name', async () => {
    const { container } = await renderHome();
    const allowed = new Set([
      ...resolved.map((signal) => signal.seriesId),
      ...concentrationSeries,
    ]);
    for (const id of seriesIds(container)) expect(allowed).toContain(id);
  });

  it('selects the same series for a normal reader and a developer', async () => {
    const normal = await renderHome();
    const developer = await renderHome({ view: 'developer' });
    expect(seriesIds(normal.container)).toEqual(seriesIds(developer.container));
    expect(seriesIds(normal.container).length).toBeGreaterThan(0);
  });

  it('states the same measured figures to both audiences', async () => {
    const normal = await renderHome();
    const developer = await renderHome({ view: 'developer' });
    expect(tileNames(normal.container)).toEqual(tileNames(developer.container));
  });

  it('never replaces a selected signal with a narrower lens of it', async () => {
    const { container } = await renderHome();
    for (const name of tileNames(container)) {
      expect(name).not.toContain('Upstream origin');
      expect(name).not.toContain('Declared owners');
      expect(name).not.toContain('Between different declared owners');
      expect(name).not.toContain('Declared lifecycle status');
    }
  });

  it('never replaces a selected signal with the window before it', async () => {
    const { container } = await renderHome();
    const scopes = [...container.querySelectorAll('li.measure .scope')]
      .map((node) => node.textContent ?? '');
    expect(scopes).not.toContain('Previous window');
  });

  it('shows the queued-message total once, not beside the registry headline', async () => {
    const { container } = await renderHome();
    const queued = tileNames(container)
      .filter((name) => name === 'Queued-message observations'
        || name === 'Queued message observations');
    expect(queued.length).toBe(1);
  });

  it('says it is the V1 overview and links to the complete record', async () => {
    const { container } = await renderHome();
    expect(container.textContent).toContain('V1 overview');
    expect(container.querySelector('a[href="/coverage"]')).not.toBeNull();
  });

  it('states the way to the complete record once, not once per family panel', async () => {
    const { container } = await renderHome();
    const main = container.querySelector('#main');
    expect(main).not.toBeNull();
    // Every family panel still says what it is and what it is not. What none of
    // them repeats is the destination: one link in the overview introduction is
    // what accounts for everything all four of them leave out.
    const panels = (main?.textContent ?? '').split('This is the V1 overview.').length - 1;
    expect(panels).toBe(HOME_OVERVIEW_FAMILIES.length);
    expect(main?.querySelectorAll('a[href="/coverage"]').length).toBe(1);
  });

  it('keeps the one link in the introduction rather than in the site navigation', async () => {
    const { container } = await renderHome();
    const intro = container.querySelector('#main section[aria-labelledby="aan-overview"]');
    expect(intro).not.toBeNull();
    expect(intro?.querySelectorAll('a[href="/coverage"]').length).toBe(1);
  });

  it('never claims the overview is every signal the family carries', async () => {
    const { container } = await renderHome();
    expect(container.textContent).not.toContain('Every signal in this family');
  });

  it('leaves a selected series this Publication does not carry absent, not zero', async () => {
    // `weak_component_count` is selected and this fixture does not carry it.
    const absent = HOME_OVERVIEW_SELECTION
      .filter((entry) => !resolved.some((signal) => signal.metric === entry.metric));
    expect(absent.length).toBeGreaterThan(0);
    const { container } = await renderHome();
    for (const entry of absent) {
      expect(tileNames(container).join(' ')).not.toContain(entry.metric.split('_').join(' '));
    }
  });
});

describe('coverage stays the complete record', () => {
  it('renders one tile for every signal in the Publication', async () => {
    const { container } = await renderCoverage();
    expect(container.querySelectorAll('li.measure').length).toBe(fixtureSignals.length);
  });

  it('renders the same complete record for a normal reader and a developer', async () => {
    const normal = await renderCoverage();
    const developer = await renderCoverage({ view: 'developer' });
    expect(seriesIds(normal.container).length).toBe(fixtureSignals.length);
    expect(seriesIds(normal.container)).toEqual(seriesIds(developer.container));
  });

  it('renders narrower lenses Home does not show', async () => {
    const { container } = await renderCoverage();
    const names = tileNames(container).join(' | ');
    expect(names).toContain('Upstream origin wallet initiated');
    expect(names).toContain('Declared owners different');
    expect(names).toContain('Declared lifecycle status Live');
  });

  it('renders records with no measurement alongside measured ones', async () => {
    const { container } = await renderCoverage();
    expect(container.textContent).toContain('No measurement');
    expect(container.textContent).toContain('That is not a zero');
    expect(container.querySelectorAll('li.measure .num').length).toBeGreaterThan(0);
  });

  it('still accounts for every signal in the family as every signal', async () => {
    const { container } = await renderCoverage();
    expect(container.textContent).toContain('Every signal in this family');
  });

  it('renders strictly more tiles than Home', async () => {
    const coverage = await renderCoverage();
    vi.unstubAllGlobals();
    const home = await renderHome();
    expect(coverage.container.querySelectorAll('li.measure').length)
      .toBeGreaterThan(home.container.querySelectorAll('li.measure').length);
  });
});
