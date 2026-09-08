import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AgentPage from '@/app/agents/[agentId]/page.tsx';
import AgentsPage from '@/app/agents/page.tsx';
import CorrectionsPage from '@/app/corrections/page.tsx';
import CoveragePage from '@/app/coverage/page.tsx';
import DevelopersPage from '@/app/developers/page.tsx';
import DisputePage from '@/app/dispute/page.tsx';
import EditionPage from '@/app/editions/[slug]/page.tsx';
import EditionsPage from '@/app/editions/page.tsx';
import HomePage from '@/app/page.tsx';
import InteractionPage from '@/app/interactions/[id]/page.tsx';
import InteractionsPage from '@/app/interactions/page.tsx';
import MethodPage from '@/app/method/page.tsx';
import NetworkPage from '@/app/network/page.tsx';
import ProgramPage from '@/app/programs/[programId]/page.tsx';
import ProgramsPage from '@/app/programs/page.tsx';
import SearchPage from '@/app/search/page.tsx';
import StatusPage from '@/app/status/page.tsx';
import { NAV_PATHS, PRIMARY_PATHS } from '@/components/shell/SiteNav.tsx';
import { FIXTURE_PUBLICATION_ID } from '@/test/fixtures/publications/envelope.ts';
import {
  FIXTURE_EDITION_SLUG,
  FIXTURE_EVENT_ID,
  FIXTURE_PARTICIPANT_ID,
  FIXTURE_PROGRAM_A,
} from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';
import { FIXTURE_CLUSTER_ID, FIXTURE_TRACE_ID } from '@/test/fixtures/publications/trace.ts';

/**
 * The runtime route contract.
 *
 * `test/route/surfaces.test.tsx` proves each surface renders. This file proves
 * the surfaces are joined up: that every product path this deployment serves is
 * reachable through a real link, that no link is a prototype placeholder, that
 * a link carries the reader's pinned Publication, audience projection and
 * reading position across, and that navigation states where a reader is without
 * claiming they are somewhere else.
 *
 * The route table is written out here rather than derived from the application,
 * so a page that quietly stops linking somewhere fails instead of shrinking the
 * contract it is checked against.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Every product page template this deployment serves. */
const FIXED_PATHS = [
  '/',
  '/agents',
  '/interactions',
  '/programs',
  '/network',
  '/editions',
  '/method',
  '/coverage',
  '/corrections',
  '/status',
  '/dispute',
  '/developers',
] as const;

/** Search is a surface with no navigation entry: it is reached from the form. */
const EXTRA_PATHS = ['/search'] as const;

const DYNAMIC_PATHS = [
  '/editions/[slug]',
  '/agents/[agentId]',
  '/programs/[programId]',
  '/interactions/[id]',
  '/interactions/[id]#event',
] as const;

type SearchInput = Readonly<Record<string, string>>;

function search(params: SearchInput = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

type Surface = {
  /** The path a reader is actually on. */
  readonly path: string;
  /** The navigation entry this surface sits under, when it is not one itself. */
  readonly section?: string;
  readonly render: (params?: SearchInput) => Promise<React.ReactElement>;
};

const SURFACES: Readonly<Record<string, Surface>> = {
  '/': { path: '/', render: (p) => HomePage({ searchParams: search(p) }) },
  '/agents': { path: '/agents', render: (p) => AgentsPage({ searchParams: search(p) }) },
  '/interactions': {
    path: '/interactions',
    render: (p) => InteractionsPage({ searchParams: search(p) }),
  },
  '/programs': { path: '/programs', render: (p) => ProgramsPage({ searchParams: search(p) }) },
  '/search': {
    path: '/search',
    render: (p) => SearchPage({ searchParams: search({ q: 'fixture-alpha', ...p }) }),
  },
  '/network': { path: '/network', render: (p) => NetworkPage({ searchParams: search(p) }) },
  '/editions': { path: '/editions', render: (p) => EditionsPage({ searchParams: search(p) }) },
  '/method': { path: '/method', render: (p) => MethodPage({ searchParams: search(p) }) },
  '/coverage': { path: '/coverage', render: (p) => CoveragePage({ searchParams: search(p) }) },
  '/corrections': {
    path: '/corrections',
    render: (p) => CorrectionsPage({ searchParams: search(p) }),
  },
  '/status': { path: '/status', render: (p) => StatusPage({ searchParams: search(p) }) },
  '/dispute': { path: '/dispute', render: (p) => DisputePage({ searchParams: search(p) }) },
  '/developers': {
    path: '/developers',
    render: (p) => DevelopersPage({ searchParams: search(p) }),
  },
  '/editions/[slug]': {
    path: '/editions/' + FIXTURE_EDITION_SLUG,
    section: '/editions',
    render: (p) =>
      EditionPage({
        params: Promise.resolve({ slug: FIXTURE_EDITION_SLUG }),
        searchParams: search(p),
      }),
  },
  '/agents/[agentId]': {
    path: '/agents/' + encodeURIComponent(FIXTURE_PARTICIPANT_ID),
    section: '/agents',
    render: (p) =>
      AgentPage({
        params: Promise.resolve({ agentId: FIXTURE_PARTICIPANT_ID }),
        searchParams: search(p),
      }),
  },
  '/programs/[programId]': {
    path: '/programs/' + encodeURIComponent(FIXTURE_PROGRAM_A),
    section: '/programs',
    render: (p) =>
      ProgramPage({
        params: Promise.resolve({ programId: FIXTURE_PROGRAM_A }),
        searchParams: search(p),
      }),
  },
  '/interactions/[id]': {
    path: '/interactions/' + encodeURIComponent(FIXTURE_TRACE_ID),
    section: '/interactions',
    render: (p) =>
      InteractionPage({
        params: Promise.resolve({ id: FIXTURE_TRACE_ID }),
        searchParams: search(p),
      }),
  },
  '/interactions/[id]#event': {
    path: '/interactions/' + encodeURIComponent(FIXTURE_EVENT_ID),
    section: '/interactions',
    render: (p) =>
      InteractionPage({
        params: Promise.resolve({ id: FIXTURE_EVENT_ID }),
        searchParams: search(p),
      }),
  },
};

const ALL_PATHS = [...FIXED_PATHS, ...EXTRA_PATHS, ...DYNAMIC_PATHS];

async function renderPath(key: string, params: SearchInput = {}) {
  const stub = stubReadInterface();
  const element = await SURFACES[key]!.render(params);
  return { ...render(element), ...stub };
}

function anchors(container: HTMLElement): readonly HTMLAnchorElement[] {
  return Array.from(container.querySelectorAll('a[href]'));
}

/** Internal links only: in-document anchors and external URLs are not routes. */
/*
 * Links to application routes.
 *
 * A link marked `data-interface` addresses the read interface rather than a
 * page of this application: the same public host serves `/v1/...`, and those
 * paths are the interface's contract, not the route table's. They already
 * carry the Publication they belong to and have no notion of a projection, so
 * both checks below would be asking the wrong question of them.
 */
function internalTargets(container: HTMLElement): readonly string[] {
  return anchors(container)
    .filter((a) => a.getAttribute('data-interface') === null)
    .map((a) => a.getAttribute('href') ?? '')
    .filter((value) => value.startsWith('/'));
}

/** The route part of an internal link, with its query and fragment removed. */
function pathOf(target: string): string {
  const withoutFragment = target.split('#')[0] ?? target;
  return withoutFragment.split('?')[0] ?? withoutFragment;
}

/** The query of an internal link, with any fragment taken off the end first. */
function queryOf(target: string): URLSearchParams {
  const withoutFragment = target.split('#')[0] ?? target;
  return new URLSearchParams(withoutFragment.split('?')[1] ?? '');
}

/** Match a runtime path against the route table, including dynamic segments. */
function matchesRouteTable(path: string): boolean {
  if (FIXED_PATHS.includes(path as (typeof FIXED_PATHS)[number])) return true;
  if (EXTRA_PATHS.includes(path as (typeof EXTRA_PATHS)[number])) return true;
  const segments = path.split('/').filter((part) => part !== '');
  if (segments.length !== 2) return false;
  return ['editions', 'agents', 'interactions', 'programs'].includes(segments[0] ?? '');
}

describe('the route table', () => {
  it('names every product page template exactly once', () => {
    expect(ALL_PATHS).toHaveLength(18);
    expect(new Set(ALL_PATHS).size).toBe(18);
    expect(Object.keys(SURFACES).sort()).toEqual([...ALL_PATHS].sort());
  });

  it('serves every fixed path through a navigation entry', () => {
    const navPaths = NAV_PATHS.map((entry) => entry.path);
    expect([...navPaths].sort()).toEqual([...FIXED_PATHS].sort());
  });
});

describe('every surface', () => {
  it.each(ALL_PATHS)('renders %s with no placeholder link', async (key) => {
    const { container } = await renderPath(key);
      const empty = anchors(container)
        .map((a) => a.getAttribute('href') ?? '')
        .filter((value) => value === '' || value === '#');
      expect(empty).toEqual([]);
  });

  it.each(ALL_PATHS)('links only to paths the route table serves, from %s', async (key) => {
    const { container } = await renderPath(key);
      const unknown = internalTargets(container)
        .map(pathOf)
        .filter((path) => !matchesRouteTable(path));
      expect(unknown).toEqual([]);
  });

  it.each(ALL_PATHS)('reaches every fixed surface from the navigation on %s', async (key) => {
    const { container } = await renderPath(key);
      // Every fixed surface is reachable from the surface list after the body,
      // which is complete on every route. The top row is not: it carries the
      // five sections only, so a phone reader meets the page before they meet
      // Corrections, Dispute and Developers.
      const navs = Array.from(container.querySelectorAll('.site-nav, .foot-nav, nav.rc-nav'));
      expect(navs.length).toBeGreaterThan(0);
      const reached = navs.flatMap((nav) => Array.from(nav.querySelectorAll('a[href]')))
        .map((a) => pathOf(a.getAttribute('href') ?? ''));
      for (const path of FIXED_PATHS) expect(reached).toContain(path);
  });

  // Home is the Control Room and draws no surface list above its masthead at
  // all: its sections are in the room's own band, and its one complete list is
  // in the foot. Every other surface is framed by `PageShell`.
  it.each(ALL_PATHS.filter((key) => key !== '/'))(
    'opens %s on the five sections and nothing else',
    async (key) => {
      const { container } = await renderPath(key);
      const top = container.querySelector('.site-nav');
      expect(top).not.toBeNull();
      const reached = Array.from(top!.querySelectorAll('a[href]'))
        .map((a) => pathOf(a.getAttribute('href') ?? ''));
      expect(reached).toEqual(PRIMARY_PATHS.map((entry) => entry.path));
    },
  );
});

describe('navigation marks where a reader is', () => {
  // The surface list is drawn twice: above the masthead and after the body. The
  // top copy carries the five sections only, so it marks an evidence surface
  // not at all rather than wrongly. The assertion is therefore that every copy
  // holding the entry marks it, that no copy marks anything else, and that at
  // least one copy marks it.
  it.each(FIXED_PATHS)('marks %s as the current page, and marks nothing else', async (path) => {
    const { container } = await renderPath(path);
      // One navigation marks the page a reader is on: the sections row for a
      // section, the footer for an evidence surface, the wordmark on Home.
      const current = Array.from(
        container.querySelectorAll('.site-nav a[aria-current="page"], .foot-nav a[aria-current="page"], nav.rc-nav a[aria-current="page"]'),
      );
      expect(current).toHaveLength(1);
      expect(pathOf(current[0]!.getAttribute('href') ?? '')).toBe(path);
  });

  it.each(DYNAMIC_PATHS)('marks no navigation entry as the page on %s', async (key) => {
    const { container } = await renderPath(key);
      // A dossier is not the Network page. Naming a parent `aria-current="page"`
      // would tell a screen reader the reader is somewhere they are not.
      expect(container.querySelectorAll('.site-nav a[aria-current="page"], .foot-nav a[aria-current="page"]')).toHaveLength(0);
      const navs = Array.from(container.querySelectorAll('.site-nav, .foot-nav'));
      expect(navs.length).toBeGreaterThan(0);
      let marked = 0;
      for (const nav of navs) {
        const section = Array.from(nav.querySelectorAll('a[data-current="section"]'));
        expect(section.length).toBeLessThanOrEqual(1);
        for (const link of section) {
          expect(pathOf(link.getAttribute('href') ?? '')).toBe(SURFACES[key]!.section);
          marked += 1;
        }
      }
      expect(marked).toBeGreaterThan(0);
  });

  it.each(DYNAMIC_PATHS)('returns to its parent surface from %s', async (key) => {
    const { container } = await renderPath(key);
      const targets = internalTargets(container).map(pathOf);
      expect(targets).toContain(SURFACES[key]!.section);
  });
});

describe('a pinned Publication and a projection survive navigation', () => {
  const pinned = { publication: FIXTURE_PUBLICATION_ID, view: 'developer' } as const;

  it.each(ALL_PATHS)('carries both across every internal link on %s', async (key) => {
    const { container } = await renderPath(key, pinned);
    // The audience switch is the one control whose job is to change the
    // projection, so it is the one place a `view` may differ. It must still
    // carry the pin, which is checked with every other link below.
    const switching = new Set(
      Array.from(container.querySelectorAll('.audience-switch a[href]'))
        .map((a) => a.getAttribute('href') ?? ''),
    );
    // Exactly one link is allowed to drop the pin: the exit from a pinned
    // reading back to the current Publication. It is marked so that a link
    // that drops the pin by accident still fails this test.
    const leaving = new Set(
      Array.from(container.querySelectorAll('a[data-drops-pin="true"][href]'))
        .map((a) => a.getAttribute('href') ?? ''),
    );
    const droppedPin: string[] = [];
    const droppedView: string[] = [];
    for (const target of internalTargets(container)) {
      const query = queryOf(target);
      // Every link states a Publication. A link that pins a different one is
      // choosing it on purpose: a correction notice points at what it corrects.
      if (query.get('publication') === null && !leaving.has(target)) droppedPin.push(target);
      if (!switching.has(target) && query.get('view') !== 'developer') {
        droppedView.push(target);
      }
    }
    expect(droppedPin).toEqual([]);
    expect(droppedView).toEqual([]);
  });
});

describe('a reading position survives the audience switch', () => {
  const cases: readonly { readonly key: string; readonly params: SearchInput }[] = [
    { key: '/interactions', params: { cursor: 'cursor-2' } },
    { key: '/editions', params: { cursor: 'cursor-2' } },
    { key: '/corrections', params: { cursor: 'cursor-2' } },
    { key: '/programs', params: { filter: 'observed', order: 'program_id' } },
  ];

  it.each(cases)('keeps $params on $key', async ({ key, params }) => {
    const { container } = await renderPath(key, params);
      const switchLinks = Array.from(
        container.querySelectorAll('.audience-switch a[href]'),
      ).map((a) => a.getAttribute('href') ?? '');
      expect(switchLinks.length).toBeGreaterThan(0);
      for (const target of switchLinks) {
        const query = queryOf(target);
        for (const [name, value] of Object.entries(params)) {
          // Changing projection is a density choice. It must not also return a
          // reader to the first page or to a list they did not ask for.
          expect(query.get(name)).toBe(value);
        }
      }
  });

  it.each(DYNAMIC_PATHS)('points the audience switch at %s itself', async (key) => {
    const { container } = await renderPath(key);
      const switchLinks = Array.from(
        container.querySelectorAll('.audience-switch a[href]'),
      ).map((a) => pathOf(a.getAttribute('href') ?? ''));
      expect(switchLinks.length).toBeGreaterThan(0);
      for (const target of switchLinks) expect(target).toBe(SURFACES[key]!.path);
  });
});

describe('dynamic paths are built from encoded identifiers', () => {
  it('encodes the identifier a row links to', async () => {
    const { container } = await renderPath('/interactions');
      const targets = internalTargets(container).map(pathOf);
      const traceTargets = targets.filter((path) => path.startsWith('/interactions/'));
      expect(traceTargets.length).toBeGreaterThan(0);
      for (const target of traceTargets) {
        const id = target.slice('/interactions/'.length);
        expect(id).not.toBe('');
        // A path segment must survive a round trip: an identifier is carried,
        // never re-parsed out of a link that lost part of it.
        expect(encodeURIComponent(decodeURIComponent(id))).toBe(id);
      }
  });

  it('reaches a program page from the register', async () => {
    const { container } = await renderPath('/programs');
      const targets = internalTargets(container).map(pathOf);
      expect(targets).toContain('/programs/' + encodeURIComponent(FIXTURE_PROGRAM_A));
  });

  it('reaches an agent page from the participant register', async () => {
    const { container } = await renderPath('/agents');
      const targets = internalTargets(container).map(pathOf);
      expect(targets).toContain('/agents/' + encodeURIComponent(FIXTURE_PARTICIPANT_ID));
  });

  it('opens a search hit on the surface that holds the record', async () => {
    const { container } = await renderPath('/search');
      const targets = internalTargets(container).map(pathOf);
      expect(targets).toContain('/programs/' + encodeURIComponent(FIXTURE_PROGRAM_A));
  });

  it('reaches an edition from the editions index', async () => {
    const { container } = await renderPath('/editions');
      const targets = internalTargets(container).map(pathOf);
      expect(targets).toContain('/editions/' + encodeURIComponent(FIXTURE_EDITION_SLUG));
  });

  it('builds a dispute link that names the record being disputed', async () => {
    const { container } = await renderPath('/programs/[programId]');
      const disputes = internalTargets(container)
        .filter((target) => pathOf(target) === '/dispute')
        .map((target) => new URLSearchParams(target.split('?')[1] ?? ''));
      // The navigation reaches the blank form; the dossier's own call to action
      // arrives with the record already named.
      const targeted = disputes.filter((query) => query.get('target') !== null);
      expect(targeted).toHaveLength(1);
      expect(targeted[0]!.get('kind')).toBe('agent');
      expect(targeted[0]!.get('target')).toBe(FIXTURE_PROGRAM_A);
  });

  it('renders a context cluster under the same path shape as an interaction', async () => {
    stubReadInterface();
    {
      const element = await InteractionPage({
        params: Promise.resolve({ id: FIXTURE_CLUSTER_ID }),
        searchParams: search(),
      });
      const { container } = render(element);
      const switchLinks = Array.from(
        container.querySelectorAll('.audience-switch a[href]'),
      ).map((a) => pathOf(a.getAttribute('href') ?? ''));
      for (const target of switchLinks) {
        expect(target).toBe('/interactions/' + encodeURIComponent(FIXTURE_CLUSTER_ID));
      }
    }
  });
});
