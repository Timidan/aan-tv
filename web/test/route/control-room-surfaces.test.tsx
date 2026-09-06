import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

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
import {
  FIXTURE_EDITION_SLUG,
  FIXTURE_EVENT_ID,
  FIXTURE_PARTICIPANT_ID,
  FIXTURE_PROGRAM_A,
} from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';
import { FIXTURE_TRACE_ID } from '@/test/fixtures/publications/trace.ts';

/**
 * Every product surface is a Control Room surface.
 *
 * `route-contract.test.tsx` proves the thirteen templates are joined up.
 * `roll-call.test.tsx` proves Home is the prototype it is specified to be. This
 * file proves the thing that is easy to lose one route at a time: that the
 * twelve surfaces under the landing page all open with the same instrument
 * frame, and that none of them has quietly reverted to the text-first
 * composition the Control Room replaced.
 *
 * Home is deliberately not one of them. `/` is a port of
 * `design/ui/roll-call-a2-control-room.html`, which opens as a photographic
 * arena rather than as an instrument frame, and it is held to that page's own
 * contract in `roll-call.test.tsx` instead. It is still listed here, so the
 * census below still counts thirteen templates and a surface cannot leave the
 * contract by being forgotten.
 *
 * The route list is written out here rather than derived from the application,
 * so a surface that stops being a Control Room surface fails instead of
 * shrinking the contract it is checked against.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

/** Every product page template, keyed by the `data-route` its header carries. */
const SURFACES: readonly {
  readonly route: string;
  readonly render: () => Promise<React.ReactElement>;
}[] = [
  { route: '/', render: () => HomePage({ searchParams: search() }) },
  { route: '/agents', render: () => AgentsPage({ searchParams: search() }) },
  { route: '/interactions', render: () => InteractionsPage({ searchParams: search() }) },
  { route: '/programs', render: () => ProgramsPage({ searchParams: search() }) },
  {
    route: '/search',
    render: () => SearchPage({ searchParams: search({ q: 'fixture-alpha' }) }),
  },
  { route: '/network', render: () => NetworkPage({ searchParams: search() }) },
  { route: '/editions', render: () => EditionsPage({ searchParams: search() }) },
  { route: '/method', render: () => MethodPage({ searchParams: search() }) },
  { route: '/coverage', render: () => CoveragePage({ searchParams: search() }) },
  { route: '/corrections', render: () => CorrectionsPage({ searchParams: search() }) },
  { route: '/status', render: () => StatusPage({ searchParams: search() }) },
  { route: '/dispute', render: () => DisputePage({ searchParams: search() }) },
  { route: '/developers', render: () => DevelopersPage({ searchParams: search() }) },
  {
    route: '/editions/[slug]',
    render: () => EditionPage({
      params: Promise.resolve({ slug: FIXTURE_EDITION_SLUG }),
      searchParams: search(),
    }),
  },
  {
    route: '/agents/[agentId]',
    render: () => AgentPage({
      params: Promise.resolve({ agentId: FIXTURE_PARTICIPANT_ID }),
      searchParams: search(),
    }),
  },
  {
    route: '/programs/[programId]',
    render: () => ProgramPage({
      params: Promise.resolve({ programId: FIXTURE_PROGRAM_A }),
      searchParams: search(),
    }),
  },
  {
    route: '/interactions/[id]',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_TRACE_ID }),
      searchParams: search(),
    }),
  },
  {
    route: '/interactions/[id]#event',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_EVENT_ID }),
      searchParams: search(),
    }),
  },
];

/** The page template a list key names; `#…` marks a branch of the same template. */
function template(route: string): string {
  return route.split('#')[0] ?? route;
}

async function renderSurface(route: string) {
  const surface = SURFACES.find((entry) => entry.route === route);
  if (surface === undefined) throw new Error('no surface for ' + route);
  stubReadInterface();
  return render(await surface.render());
}

const ROUTES = SURFACES.map((surface) => surface.route);

/** Every surface that opens with the Control Room instrument frame. */
const FRAMED_ROUTES = ROUTES.filter((route) => route !== '/');

/** The web package root, so the source itself can be read back. */
const WEB_ROOT = join(import.meta.dirname, '..', '..');

function sourceOf(...parts: readonly string[]): string {
  return readFileSync(join(WEB_ROOT, ...parts), 'utf8');
}

describe('the Control Room frame', () => {
  it('covers all thirteen product surfaces exactly once', () => {
    expect(ROUTES).toHaveLength(18);
    expect(new Set(ROUTES).size).toBe(18);
    // Twelve of them open with the frame. The thirteenth is the landing page.
    expect(FRAMED_ROUTES).toHaveLength(17);
    expect(FRAMED_ROUTES).not.toContain('/');
  });

  it.each(FRAMED_ROUTES)('opens %s with one Control Room header', async (route) => {
    const { container } = await renderSurface(route);
    const headers = container.querySelectorAll('header.masthead.control-room');
    expect(headers).toHaveLength(1);
    expect(headers[0]?.getAttribute('data-surface')).toBe('control-room');
    expect(headers[0]?.getAttribute('data-route')).toBe(template(route));
  });

  it.each(FRAMED_ROUTES)('gives %s a display headline above every other heading', async (route) => {
    const { container } = await renderSurface(route);
    const header = container.querySelector('header.control-room');
    const headline = header?.querySelector('h1.display');
    expect(headline).not.toBeNull();
    expect((headline?.textContent ?? '').trim().length).toBeGreaterThan(0);
    // Exactly one first-level heading, and it is the one in the frame.
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });

  it.each(FRAMED_ROUTES)('gives %s a named instrument that draws something', async (route) => {
    const { container } = await renderSurface(route);
    const field = container.querySelector('header.control-room .cr-field');
    expect(field).not.toBeNull();
    expect(field?.getAttribute('data-instrument')).toBe(template(route));
    expect((field?.getAttribute('aria-label') ?? '').length).toBeGreaterThan(0);
    // A drawn shape, or — when a read did not complete — the sentence that
    // stands in its place. Never an empty slot.
    expect((field?.textContent ?? '').trim().length).toBeGreaterThan(0);
    expect(field?.querySelector('figure, ol, ul, svg, table, .edition-plate')).not.toBeNull();
  });

  it.each(FRAMED_ROUTES)('states %s as readings in a rail, not as a paragraph', async (route) => {
    const { container } = await renderSurface(route);
    const panels = container.querySelectorAll('header.control-room .panel-rail .panel');
    expect(panels.length).toBeGreaterThan(0);
    for (const panel of panels) {
      // Every reading declares which kind of fact it is, so an observed figure
      // and a declared one can never be read as the same thing.
      expect(['observed', 'declared', 'operational'])
        .toContain(panel.getAttribute('data-reading'));
    }
  });

  it.each(FRAMED_ROUTES)('keeps the orientation on %s to one short sentence', async (route) => {
    const { container } = await renderSurface(route);
    const deck = container.querySelector('header.control-room .deck');
    // A deck is optional; a methodology paragraph in the frame is not allowed.
    if (deck === null) return;
    expect((deck.textContent ?? '').length).toBeLessThanOrEqual(220);
  });
});

describe('the text-first landing cannot come back', () => {
  it('has no Masthead component to import', () => {
    expect(existsSync(join(WEB_ROOT, 'components', 'shell', 'Masthead.tsx'))).toBe(false);
  });

  it('imports no Masthead on any surface', () => {
    for (const file of ['app/page.tsx', 'components/shell/PageShell.tsx']) {
      expect(sourceOf(file)).not.toMatch(/from '@\/components\/shell\/Masthead\.tsx'/);
    }
  });

  it('opens Home with the arena rather than with prose', async () => {
    const { container } = await renderSurface('/');
    // The landing page's own contract is in `roll-call.test.tsx`. What is held
    // here is only that Home has not become a text masthead again.
    expect(container.querySelector('section.rc-stage canvas')).not.toBeNull();
    expect(firstPrintingElement(container.querySelector('.rc-copy'))?.tagName).toBe('H1');
  });

  it('keeps the detailed proof behind progressive disclosure on every framed surface', async () => {
    for (const route of FRAMED_ROUTES) {
      const { container } = await renderSurface(route);
      // Nothing in the frame is a proof block: the picture comes first and the
      // checking comes after it. A disclosure is allowed in the frame only
      // closed — the typed event carries the original message that way, so the
      // path stays the first thing on the screen and the source text is one
      // click under it rather than a body of text above the fold.
      const header = container.querySelector('header.control-room');
      expect(header?.querySelector('.proof-block')).toBeNull();
      for (const disclosure of header?.querySelectorAll('details') ?? []) {
        expect(disclosure.hasAttribute('open')).toBe(false);
      }
      vi.unstubAllGlobals();
    }
  });
});

/**
 * The first element in a subtree that prints text of its own.
 *
 * A layer wrapper contains its children's text but writes none itself, so the
 * rule "nothing is printed above the display line" is asked of the elements
 * that actually print rather than of the first child element.
 */
function firstPrintingElement(root: Element | null): Element | undefined {
  return Array.from(root?.querySelectorAll('*') ?? []).find((element) =>
    Array.from(element.childNodes).some((node) =>
      node.nodeType === 3 && (node.textContent ?? '').trim() !== ''));
}
