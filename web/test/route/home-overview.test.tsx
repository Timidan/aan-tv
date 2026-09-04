import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CoveragePage from '@/app/coverage/page.tsx';
import HomePage from '@/app/page.tsx';
import { parseCoverage } from '@/lib/api/developer.ts';
import { findSignal, REGISTRY_SNAPSHOT_LENS } from '@/lib/api/signals.ts';
import { homeMetricSeriesIds } from '@/lib/home/metrics.ts';
import {
  homeOverviewSignals,
  HOME_OVERVIEW_FAMILIES,
  HOME_OVERVIEW_SELECTION,
} from '@/lib/home/overview.ts';
import { fixtureCoverage, fixtureNetworkSnapshot } from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';

/**
 * What Home shows, and what only `/coverage` shows.
 *
 * Home is a bounded overview of one Publication. `/coverage` is the complete
 * immutable record. These are two different promises, and the tests below hold
 * both: Home cannot grow into the record, and Coverage cannot shrink below the
 * whole signal array the Publication carries.
 *
 * Home is now the roll call from the (since removed) roll-call prototype,
 * not the wall of measure tiles it used to be. The bound on it is therefore
 * stated in what that page draws rather than in a tile count, and the promise
 * being held is the same one: a fixed, audience-independent set of readings,
 * with exactly one stated way to everything left out.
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
 * The three registry-snapshot concentration measures.
 *
 * These are the only signals the landing page states values for. They are read
 * from the registry snapshot rather than through the overview selection, and
 * they are named here so a page that started stating some other series fails.
 */
const CONCENTRATION_METRICS: readonly string[] = [
  'distinct_declared_owners',
  'maximum_declared_owner_group_applications',
  'maximum_declared_owner_group_share',
];

const concentrationSeries = CONCENTRATION_METRICS
  .map((metric) =>
    findSignal(fixtureSignals, {
      metric,
      windowKind: 'snapshot',
      lens: REGISTRY_SNAPSHOT_LENS,
    }))
  .map((signal) => signal?.seriesId ?? '');

/** The registered-application total the fixture Publication carries. */
const FIXTURE_REGISTERED_COUNT = String(
  (fixtureNetworkSnapshot() as { readonly registered_application_count: number })
    .registered_application_count,
);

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

describe('home is the roll call, and it accounts for what it leaves out', () => {
  /**
   * What changed here, and what did not.
   *
   * Home used to be a wall of measure tiles built from the fixed V1 selection,
   * under a prose masthead. Both were replaced by the prototype landing page,
   * so every assertion below that named a tile, a family panel or the overview
   * introduction is gone: those are placements that no longer exist, and a test
   * that still matched them would only have been vacuously true.
   *
   * The promise underneath them is unchanged and is held here instead. Home is
   * still a bounded overview of one Publication; it still cannot grow into the
   * complete record; it still shows the same figures to both audiences; and the
   * one way to everything it leaves out is still stated exactly once.
   */

  it('opens as the roll call rather than as a wall of tiles', async () => {
    const { container } = await renderHome();
    // The rejected composition: measure tiles, family panels and the prose
    // masthead that stood over them. None of it is on this page.
    expect(container.querySelectorAll('li.measure')).toHaveLength(0);
    expect(container.querySelector('ul.measures')).toBeNull();
    expect(container.querySelector('header.masthead')).toBeNull();
    expect(container.textContent).not.toContain('The V1 overview of this Publication');
    // What stands in their place, in the prototype's order.
    expect(container.querySelector('section.rc-stage')).not.toBeNull();
    for (const fold of ['rc-strip', 'rc-states', 'rc-four', 'rc-band', 'rc-desk', 'rc-ledger']) {
      expect(container.querySelector('section.' + fold)).not.toBeNull();
    }
  });

  it('reads every figure it states from the Publication', async () => {
    const { container } = await renderHome();
    expect(container.querySelector('.rc-register-n')?.textContent)
      .toBe(FIXTURE_REGISTERED_COUNT);
    const counts = [...container.querySelectorAll('.rc-st .rc-n b')]
      .map((node) => node.textContent ?? '');
    expect(counts).toHaveLength(4);
    for (const count of counts) expect(count).not.toBe('Not read');
  });

  it('states the same readings to a normal reader and a developer', async () => {
    const normal = await renderHome();
    const developer = await renderHome({ view: 'developer' });
    // The register, the three observed states and the declared total.
    const readings = (container: HTMLElement) => [
      container.querySelector('.rc-register-n')?.textContent ?? '',
      ...[...container.querySelectorAll('.rc-st .rc-n b')].map((node) => node.textContent ?? ''),
    ];
    expect(readings(normal.container)).toEqual(readings(developer.container));
    expect(readings(normal.container)[0]).not.toBe('');
    // And every series the page does resolve, in the same order for both.
    expect(seriesIds(normal.container)).toEqual(seriesIds(developer.container));
    expect(seriesIds(normal.container).length).toBeGreaterThan(0);
  });

  it('states no series the declared selections did not name', async () => {
    const { container } = await renderHome();
    // The key-metrics strip and the ownership concentration are the only two
    // declared selections Home renders a series for.
    const allowed = new Set([...concentrationSeries, ...homeMetricSeriesIds(fixtureSignals)]);
    const rendered = seriesIds(container);
    expect(rendered.length).toBeGreaterThan(0);
    for (const id of rendered) expect(allowed).toContain(id);
  });

  it('states each observed state once and never adds two of them together', async () => {
    const { container } = await renderHome();
    const names = [...container.querySelectorAll('.rc-st .rc-n')]
      .map((node) => (node.textContent ?? '').replace(/[0-9\u202F]+$/, ''));
    expect(names).toEqual([
      'Named this window',
      'Named last window',
      'Named in neither',
      'On the register',
    ]);
    expect(new Set(names).size).toBe(names.length);
    // The declared total is never presented as an observed one.
    expect(container.querySelector('.rc-st[data-observed="declared"]')?.textContent)
      .toContain('Registry presence is a declaration, not behaviour');
  });

  it('states the way to the complete record once, and not in the opening screen', async () => {
    const { container } = await renderHome();
    const main = container.querySelector('#main');
    expect(main).not.toBeNull();
    // Exactly one path from the page's own body to the complete signal record,
    // and it is in the appendix under everything, not over the photograph.
    expect(main?.querySelectorAll('a[href="/coverage"]')).toHaveLength(1);
    expect(container.querySelector('section.rc-ledger a[href="/coverage"]')).not.toBeNull();
    expect(container.querySelector('section.rc-stage a[href="/coverage"]')).toBeNull();
  });

  it('points at the complete record rather than claiming to be it', async () => {
    const { container } = await renderHome();
    const link = container.querySelector('section.rc-ledger a[href="/coverage"]');
    expect(link?.textContent).toBe('Complete signal record');
    expect(container.textContent).not.toContain('Every signal in this family');
  });

  it('leaves a selected series this Publication does not carry absent, not zero', async () => {
    // `weak_component_count` is selected and this fixture does not carry it.
    const absent = HOME_OVERVIEW_SELECTION
      .filter((entry) => !resolved.some((signal) => signal.metric === entry.metric));
    expect(absent.length).toBeGreaterThan(0);
    const { container } = await renderHome();
    for (const entry of absent) {
      expect(container.textContent).not.toContain(entry.metric.split('_').join(' '));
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
