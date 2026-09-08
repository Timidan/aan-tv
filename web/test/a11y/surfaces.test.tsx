import { render } from '@testing-library/react';
import axe, { type Result } from 'axe-core';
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
import NotFound from '@/app/not-found.tsx';
import {
  FIXTURE_EDITION_SLUG,
  FIXTURE_EVENT_ID,
  FIXTURE_PARTICIPANT_ID,
  FIXTURE_PROGRAM_A,
} from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';
import { FIXTURE_TRACE_ID } from '@/test/fixtures/publications/trace.ts';

/**
 * Static accessibility over every rendered surface.
 *
 * axe-core runs against the DOM each route actually produces, so this covers
 * structure, naming, roles and relationships for the whole application rather
 * than for components in isolation.
 *
 * Contrast, focus, reduced motion and touch targets are asserted separately in
 * `foundations.test.ts` from the tokens and the stylesheet, because jsdom
 * computes neither colour nor media queries. Browser-driven journeys are not
 * run here and are not claimed anywhere.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

const SURFACES: readonly { name: string; render: () => Promise<React.ReactElement> }[] = [
  { name: 'home', render: () => HomePage({ searchParams: search() }) },
  { name: 'agents', render: () => AgentsPage({ searchParams: search() }) },
  { name: 'interactions', render: () => InteractionsPage({ searchParams: search() }) },
  { name: 'programs', render: () => ProgramsPage({ searchParams: search() }) },
  {
    name: 'search',
    render: () => SearchPage({ searchParams: search({ q: 'fixture-alpha' }) }),
  },
  { name: 'network', render: () => NetworkPage({ searchParams: search() }) },
  {
    name: 'agent',
    render: () => AgentPage({
      params: Promise.resolve({ agentId: FIXTURE_PARTICIPANT_ID }),
      searchParams: search(),
    }),
  },
  {
    name: 'program',
    render: () => ProgramPage({
      params: Promise.resolve({ programId: FIXTURE_PROGRAM_A }),
      searchParams: search(),
    }),
  },
  {
    name: 'interaction',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_TRACE_ID }),
      searchParams: search(),
    }),
  },
  {
    name: 'event',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_EVENT_ID }),
      searchParams: search(),
    }),
  },
  { name: 'editions', render: () => EditionsPage({ searchParams: search() }) },
  {
    name: 'edition',
    render: () => EditionPage({
      params: Promise.resolve({ slug: FIXTURE_EDITION_SLUG }),
      searchParams: search(),
    }),
  },
  { name: 'method', render: () => MethodPage({ searchParams: search() }) },
  { name: 'coverage', render: () => CoveragePage({ searchParams: search() }) },
  { name: 'status', render: () => StatusPage({ searchParams: search() }) },
  { name: 'corrections', render: () => CorrectionsPage({ searchParams: search() }) },
  { name: 'dispute', render: () => DisputePage({ searchParams: search() }) },
  { name: 'developers', render: () => DevelopersPage({ searchParams: search() }) },
];

async function violationsOf(element: HTMLElement): Promise<Result[]> {
  const results = await axe.run(element, {
    // jsdom cannot compute colour; contrast is asserted from the tokens.
    rules: { 'color-contrast': { enabled: false } },
  });
  return results.violations;
}

function describeViolations(violations: readonly Result[]): string {
  return violations.map((violation) => violation.id + ': ' + violation.help).join('\n');
}

describe('rendered surfaces have no axe violations', () => {
  for (const surface of SURFACES) {
    it('is accessible: ' + surface.name, async () => {
      stubReadInterface();
      const { container } = render(await surface.render());
      expect(describeViolations(await violationsOf(container))).toBe('');
    });
  }

  it('is accessible: dispute with intake configured', async () => {
    vi.stubEnv('AAN_INTAKE_BASE_URL', 'http://127.0.0.1:4998');
    stubReadInterface();
    const { container } = render(await DisputePage({ searchParams: search() }));
    expect(describeViolations(await violationsOf(container))).toBe('');
  });

  it('is accessible: not found', async () => {
    const { container } = render(<NotFound />);
    expect(describeViolations(await violationsOf(container))).toBe('');
  });

});

describe('structure every surface must hold', () => {
  it('names one main landmark per surface', async () => {
    for (const surface of SURFACES) {
      stubReadInterface();
      const { container } = render(await surface.render());
      expect(container.querySelectorAll('main').length).toBe(1);
      expect(container.querySelector('main')?.getAttribute('id')).toBe('main');
      vi.unstubAllGlobals();
    }
  });

  /**
   * Unique ids, asserted here rather than left to axe.
   *
   * axe-core 4.10 ships `duplicate-id` and `duplicate-id-active` tagged
   * `deprecated` and `wcag2a-obsolete`, and both are disabled by default. Only
   * `duplicate-id-aria` runs, and it looks at ids referenced from ARIA
   * attributes and labels. A repeated id on a list item that only an in-page
   * link points at is invisible to it, which is exactly how the complex
   * explanation surface shipped two elements with one id.
   *
   * So the property is asserted directly, over the DOM each route produces,
   * and it does not depend on any axe rule staying enabled.
   */
  it('gives every element on every surface an id no other element has', async () => {
    for (const surface of SURFACES) {
      stubReadInterface();
      const { container } = render(await surface.render());

      const seen = new Map<string, number>();
      for (const node of container.querySelectorAll('[id]')) {
        seen.set(node.id, (seen.get(node.id) ?? 0) + 1);
      }
      const repeated = [...seen.entries()]
        .filter(([, count]) => count > 1)
        .map(([id, count]) => id + ' ×' + String(count));

      expect({ surface: surface.name, repeated }).toEqual({ surface: surface.name, repeated: [] });
      vi.unstubAllGlobals();
    }
  });

  it('resolves every in-page link to exactly one element', async () => {
    for (const surface of SURFACES) {
      stubReadInterface();
      const { container } = render(await surface.render());

      for (const anchor of container.querySelectorAll('a[href^="#"]')) {
        const target = (anchor.getAttribute('href') ?? '').slice(1);
        if (target === '') continue;
        const matches = [...container.querySelectorAll('[id]')]
          .filter((node) => node.id === target).length;
        expect({ surface: surface.name, target, matches })
          .toEqual({ surface: surface.name, target, matches: 1 });
      }
      vi.unstubAllGlobals();
    }
  });

  it('resolves every aria-labelledby target within the same render', async () => {
    for (const surface of SURFACES) {
      stubReadInterface();
      const { container } = render(await surface.render());
      const present = new Set([...container.querySelectorAll('[id]')].map((node) => node.id));
      for (const node of container.querySelectorAll('[aria-labelledby]')) {
        for (const id of (node.getAttribute('aria-labelledby') ?? '').split(/\s+/)) {
          expect({ surface: surface.name, id, resolved: present.has(id) })
            .toEqual({ surface: surface.name, id, resolved: true });
        }
      }
      vi.unstubAllGlobals();
    }
  });

  it('gives every table a caption and both header directions', async () => {
    for (const surface of SURFACES) {
      stubReadInterface();
      const { container } = render(await surface.render());
      for (const table of container.querySelectorAll('table')) {
        expect(table.querySelector('caption')).not.toBeNull();
        expect(table.querySelectorAll('th[scope="col"]').length).toBeGreaterThan(0);
        expect(table.querySelectorAll('th[scope="row"]').length).toBeGreaterThan(0);
      }
      vi.unstubAllGlobals();
    }
  });

  it('hides every diagram so its table carries the record', async () => {
    stubReadInterface();
    const { container } = render(
      await InteractionPage({
        params: Promise.resolve({ id: FIXTURE_TRACE_ID }),
        searchParams: search(),
      }),
    );
    const diagrams = container.querySelectorAll('svg.graph');
    expect(diagrams.length).toBeGreaterThan(0);
    for (const svg of diagrams) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('focusable')).toBe('false');
    }
  });

  it('labels every form control on the dispute surface', async () => {
    vi.stubEnv('AAN_INTAKE_BASE_URL', 'http://127.0.0.1:4998');
    stubReadInterface();
    const { container } = render(await DisputePage({ searchParams: search() }));

    for (const control of container.querySelectorAll('input, select, textarea')) {
      const id = control.getAttribute('id');
      const labelled = control.getAttribute('aria-label') !== null
        || (id !== null && container.querySelector('label[for="' + id + '"]') !== null);
      expect({ name: control.getAttribute('name'), labelled }).toEqual({
        name: control.getAttribute('name'),
        labelled: true,
      });
    }
  });

  /**
   * Audience, filter and order are links that load a new page.
   *
   * A tab swaps a panel inside the same document and owns arrow-key navigation.
   * Announcing a full-page link as a tab promises a reader an interaction this
   * application does not implement, so these carry navigation semantics and mark
   * the current page instead.
   */
  it('gives every projection and ordering control navigation semantics, not tab semantics', async () => {
    stubReadInterface();
    for (const surface of SURFACES) {
      const { container } = render(await surface.render());
      expect({
        surface: surface.name,
        tablists: container.querySelectorAll('[role="tablist"]').length,
        tabs: container.querySelectorAll('[role="tab"]').length,
        selected: container.querySelectorAll('[aria-selected]').length,
      }).toEqual({ surface: surface.name, tablists: 0, tabs: 0, selected: 0 });
    }
  });

  it('names each control group and marks the active link as the current page', async () => {
    stubReadInterface();
    const { container } = render(await ProgramsPage({ searchParams: search() }));
    const groups = [...container.querySelectorAll('nav.control-group')];
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      const labelledBy = group.getAttribute('aria-labelledby');
      const label = group.getAttribute('aria-label');
      const named = label !== null
        || (labelledBy !== null && container.querySelector('#' + labelledBy) !== null);
      expect({ group: labelledBy ?? label, named }).toEqual({ group: labelledBy ?? label, named: true });
      expect(group.querySelectorAll('a[aria-current="page"]').length).toBe(1);
    }
  });

  it('keeps the honeypot out of the tab order and out of the accessibility tree', async () => {
    vi.stubEnv('AAN_INTAKE_BASE_URL', 'http://127.0.0.1:4998');
    stubReadInterface();
    const { container } = render(await DisputePage({ searchParams: search() }));

    const honeypot = container.querySelector('input[name="honeypot"]');
    expect(honeypot?.getAttribute('tabindex')).toBe('-1');
    expect(honeypot?.closest('.honeypot')?.getAttribute('aria-hidden')).toBe('true');
  });
});
