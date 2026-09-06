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
  fixtureEnvelope,
  FIXTURE_PREDECESSOR_PUBLICATION_ID,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';
import {
  FIXTURE_EDITION_SLUG,
  FIXTURE_EVENT_ID,
  FIXTURE_PARTICIPANT_ID,
  FIXTURE_PROGRAM_A,
  FIXTURE_PROGRAM_QUIET,
} from '@/test/fixtures/publications/records.ts';
import { stubReadInterface, type RouteOverrides } from '@/test/fixtures/publications/server.ts';
import {
  fixtureTrace,
  FIXTURE_CLUSTER_ID,
  FIXTURE_TRACE_ID,
} from '@/test/fixtures/publications/trace.ts';

/**
 * Route tests.
 *
 * Each surface is rendered the way the application renders it: the real page
 * component, its real reads, its real parsers and its real states, against a
 * stand-in read interface that answers the same paths the generated route table
 * names.
 *
 * These are server components, so a test awaits the component and renders the
 * element it returns. There is no browser here: `test/a11y/` covers structure
 * and naming, and browser-driven journeys are not claimed anywhere.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Surface = {
  readonly name: string;
  readonly path: string;
  readonly render: () => Promise<React.ReactElement>;
};

function search(params: Readonly<Record<string, string>> = {}) {
  return Promise.resolve(params as Record<string, string | string[] | undefined>);
}

const SURFACES: readonly Surface[] = [
  { name: 'home', path: '/', render: () => HomePage({ searchParams: search() }) },
  { name: 'agents', path: '/agents', render: () => AgentsPage({ searchParams: search() }) },
  {
    name: 'interactions',
    path: '/interactions',
    render: () => InteractionsPage({ searchParams: search() }),
  },
  { name: 'programs', path: '/programs', render: () => ProgramsPage({ searchParams: search() }) },
  {
    name: 'search',
    path: '/search',
    render: () => SearchPage({ searchParams: search({ q: 'fixture-alpha' }) }),
  },
  { name: 'network', path: '/network', render: () => NetworkPage({ searchParams: search() }) },
  {
    name: 'agent',
    path: '/agents',
    render: () => AgentPage({
      params: Promise.resolve({ agentId: FIXTURE_PARTICIPANT_ID }),
      searchParams: search(),
    }),
  },
  {
    name: 'program',
    path: '/programs',
    render: () => ProgramPage({
      params: Promise.resolve({ programId: FIXTURE_PROGRAM_A }),
      searchParams: search(),
    }),
  },
  {
    name: 'interaction',
    path: '/interactions',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_TRACE_ID }),
      searchParams: search(),
    }),
  },
  {
    name: 'context cluster',
    path: '/interactions',
    render: () => InteractionPage({
      params: Promise.resolve({ id: FIXTURE_CLUSTER_ID }),
      searchParams: search(),
    }),
  },
  { name: 'editions', path: '/editions', render: () => EditionsPage({ searchParams: search() }) },
  {
    name: 'edition',
    path: '/editions',
    render: () => EditionPage({
      params: Promise.resolve({ slug: FIXTURE_EDITION_SLUG }),
      searchParams: search(),
    }),
  },
  { name: 'method', path: '/method', render: () => MethodPage({ searchParams: search() }) },
  { name: 'coverage', path: '/coverage', render: () => CoveragePage({ searchParams: search() }) },
  { name: 'status', path: '/status', render: () => StatusPage({ searchParams: search() }) },
  {
    name: 'corrections',
    path: '/corrections',
    render: () => CorrectionsPage({ searchParams: search() }),
  },
  { name: 'dispute', path: '/dispute', render: () => DisputePage({ searchParams: search() }) },
  {
    name: 'developers',
    path: '/developers',
    render: () => DevelopersPage({ searchParams: search() }),
  },
];

/** A surface by the name the list gives it, so a test never depends on list order. */
function surface(name: string): Surface {
  const found = SURFACES.find((entry) => entry.name === name);
  if (found === undefined) throw new Error('no surface named ' + name);
  return found;
}

async function renderSurface(surface: Surface, overrides: RouteOverrides = {}) {
  const stub = stubReadInterface(overrides);
  const element = await surface.render();
  const result = render(element);
  return { ...result, ...stub };
}

describe('every surface renders from one publication', () => {
  for (const surface of SURFACES) {
    it('renders: ' + surface.name, async () => {
      const { container } = await renderSurface(surface);
      expect(container.querySelector('main#main')).not.toBeNull();
      expect(container.textContent).not.toBe('');
    });
  }

  it('pins every evidence read to the selected publication', async () => {
    const stub = stubReadInterface();
    const element = await HomePage({ searchParams: search() });
    render(element);

    const evidenceCalls = stub.fetchMock.mock.calls
      .map((call) => new URL(String(call[0])))
      .filter((url) => url.pathname !== '/v1/status' && url.pathname !== '/v1/publications/current');
    expect(evidenceCalls.length).toBeGreaterThan(0);
    for (const url of evidenceCalls) {
      expect(url.searchParams.get('publication')).toBe(FIXTURE_PUBLICATION_ID);
    }
  });

  /**
   * The order that matters, and the order that does not.
   *
   * One Publication is selected before anything is read, and the Live Monitor
   * is a separate clock read on its own. Those two stay sequential. Every
   * evidence read that follows is pinned to the same selection and cannot
   * change it, so issuing them one after another only added the interface's
   * round trips together.
   *
   * This holds the evidence reads open and counts how many were issued before
   * any of them produced an answer. Sequentially there would be one.
   *
   * Which five they are is a property of what the landing page draws — the
   * register, the signal record behind it, the Tape line, the correction desk
   * and the Edition plate. What is held here is that none of them waits on
   * another, whatever the page grows to draw.
   */
  it('issues Home’s pinned evidence reads together, not one after another', async () => {
    const stub = stubReadInterface();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const issued: string[] = [];

    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const pathname = new URL(String(input)).pathname;
      if (pathname === '/v1/status' || pathname === '/v1/publications/current') {
        return stub.fetchMock(input, init);
      }
      issued.push(pathname);
      return held.then(() => stub.fetchMock(input, init));
    });

    const rendering = HomePage({ searchParams: search() });
    // Let the selection and the clock settle, and the reads after them be sent.
    for (let turn = 0; turn < 4; turn += 1) {
      await new Promise((resolve) => { setTimeout(resolve, 0); });
    }

    const pinned = [
      '/v1/corrections',
      '/v1/coverage',
      '/v1/editions',
      '/v1/events',
      '/v1/network',
      '/v1/programs',
    ];
    expect(issued.length).toBe(pinned.length);
    expect([...issued].sort()).toEqual(pinned);

    release();
    render(await rendering);
  });

  it('never pins the live monitor clock to a publication', async () => {
    const stub = stubReadInterface();
    render(await HomePage({ searchParams: search() }));

    const status = stub.fetchMock.mock.calls
      .map((call) => new URL(String(call[0])))
      .find((url) => url.pathname === '/v1/status');
    expect(status?.search).toBe('');
  });
});

describe('home', () => {
  it('labels the two clocks separately and never merges them', async () => {
    const { container } = await renderSurface(surface('home'));
    expect(container.textContent).toContain('Evidence published through');
    expect(container.textContent).toContain('Monitor checked at');
    // Two clocks, two <time> values, never one figure standing in for both.
    const clocks = container.querySelectorAll('section.rc-ledger .clock time');
    expect(clocks).toHaveLength(2);
    expect(clocks[0]?.getAttribute('datetime')).not.toBe(clocks[1]?.getAttribute('datetime'));
    expect(container.textContent).toContain('A newer monitor time does not mean newer evidence');
  });

  it('shows the trailing window, the comparison and the concentration', async () => {
    const { container } = await renderSurface(surface('home'));
    expect(container.textContent).toContain('Current 14-day window');
    expect(container.textContent).toContain('Concentration of declared ownership');
    expect(container.textContent).toContain('Current window against previous');
  });

  it('states what the Publication cannot show', async () => {
    const { container } = await renderSurface(surface('home'));
    expect(container.textContent).toContain('What this Publication cannot show');
    expect(container.textContent).toContain('interaction.payload');
  });

  it('shows a quiet window as a measured result, not as a broken read', async () => {
    const { container } = await renderSurface(surface('home'), {
      '/v1/events': { ...emptyTapeEnvelope() },
    });
    // Quiet is what the feed read, and it is all this line may say: source
    // health is the Live Monitor's reading and is stated where that is read.
    expect(container.textContent).toContain('Quiet · 0 ·');
    expect(container.textContent).toContain('No event inside this Publication');
  });

  it('withholds rather than showing a zero when a read does not complete', async () => {
    const { container } = await renderSurface(surface('home'), { '/v1/coverage': null });
    expect(container.textContent).toContain('Signals not read');
    expect(container.textContent).toContain('never converted into a zero');
    expect(container.textContent).not.toContain('Concentration of declared ownership');
  });

  it('renders nothing from evidence when no publication can be selected', async () => {
    const { container } = await renderSurface(surface('home'), {
      '/v1/publications/current': null,
    });
    expect(container.textContent).toContain('No Publication selected');
    expect(container.textContent).not.toContain(FIXTURE_PUBLICATION_ID);
  });

  // `GET /v1/corrections?publication=P` returns the corrections P carries, and
  // the interface only ever builds one against P's predecessor. This is that
  // relationship end to end: the read is pinned to the selected Publication,
  // every correction it returns names a different Publication, and the notice
  // still reaches the page.
  it('shows a correction the selected Publication carries for its predecessor', async () => {
    const { container } = await renderSurface(surface('home'));
    expect(container.textContent).toContain('Superseded');
    expect(container.textContent).toContain('Read the corrected Publication');
    expect(container.querySelector(
      'a[href*="publication=' + FIXTURE_PREDECESSOR_PUBLICATION_ID + '"]',
    )).not.toBeNull();
  });

  it('does not claim the selected Publication is the one that was corrected', async () => {
    const { container } = await renderSurface(surface('home'));
    expect(container.textContent).not.toContain('This Publication has been corrected');
  });

  it('shows no correction notice when the Publication carries none', async () => {
    const { container } = await renderSurface(surface('home'), {
      '/v1/corrections': fixtureEnvelope({ items: [], next_cursor: null }),
    });
    expect(container.textContent).not.toContain('carries a correction for earlier evidence');
  });
});

describe('network', () => {
  it('lists every registered program, including one with no observation', async () => {
    const { container } = await renderSurface(surface('programs'));
    expect(container.textContent).toContain('fixture-alpha');
    expect(container.textContent).toContain('fixture-quiet');
    expect(container.textContent)
      .toContain('None. Measured: the capture holds no observation naming this application');
  });

  it('states that ordering carries no judgment', async () => {
    const { container } = await renderSurface(surface('programs'));
    expect(container.textContent).toContain('It carries no judgment');
  });

  it('discloses how many applications no observation names', async () => {
    const { container } = await renderSurface(surface('network'));
    expect(container.textContent).toContain('Named by no observation');
    expect(container.textContent).toContain('Measured, not missing');
  });
});

describe('agent dossier', () => {
  it('keeps declarations, observations, expression and limits apart', async () => {
    const { container } = await renderSurface(surface('program'));
    for (const heading of ['Declarations', 'Observations', 'Expression', 'Corrections naming this program']) {
      expect(container.textContent).toContain(heading);
    }
  });

  it('says registry presence is not behaviour', async () => {
    const { container } = await renderSurface(surface('program'));
    expect(container.textContent).toContain('Registry presence is a declaration, not behaviour');
  });

  it('reports an application with no observation as measured, not missing', async () => {
    const stub = stubReadInterface();
    const element = await ProgramPage({
      params: Promise.resolve({ programId: FIXTURE_PROGRAM_QUIET }),
      searchParams: search(),
    });
    const { container } = render(element);
    void stub;
    expect(container.textContent)
      .toContain('That is a measurement over those windows, not a claim about all time');
  });

  it('reports all-time activity as having no measurement', async () => {
    const { container } = await renderSurface(surface('program'));
    expect(container.textContent).toContain('All-time last activity');
    expect(container.textContent).toContain('No measurement');
  });
});

describe('interaction detail', () => {
  it('indexes every shape the explainer claimed', async () => {
    const { container } = await renderSurface(surface('interaction'));
    for (const label of ['Fan-out', 'Fan-in', 'Cycle', 'Repeated pair', 'Unresolved participant']) {
      expect(container.textContent).toContain(label);
    }
  });

  it('denies a retry reading for a repeated pair', async () => {
    const { container } = await renderSurface(surface('interaction'));
    expect(container.textContent)
      .toContain('nothing here calls a repeat a retry or a correction of an earlier attempt');
  });

  it('carries the whole graph in a keyboard-reachable table', async () => {
    const { container } = await renderSurface(surface('interaction'));
    const tables = container.querySelectorAll('table.graph-table');
    expect(tables.length).toBeGreaterThanOrEqual(2);
    for (const svg of container.querySelectorAll('svg.graph')) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('introduces a context cluster as a grouping and states its rule', async () => {
    const { container } = await renderSurface(surface('context cluster'));
    expect(container.textContent).toContain('Context cluster');
    expect(container.textContent)
      .toContain('proximity, not a verified relationship and not causality');
    expect(container.textContent).toContain('shared-registered-program-time-v1');
  });

  it('stays complete when the payload and outcome capabilities are absent', async () => {
    const { container } = await renderSurface(surface('interaction'));
    expect(container.textContent).toContain('What this account cannot show');
    expect(container.textContent).toContain('interaction.outcome');
  });

  it('says so, and still shows the relationships, when there is no explanation', async () => {
    const { container } = await renderSurface(surface('interaction'), {
      ['/v1/traces/' + FIXTURE_TRACE_ID]: traceWithoutExplanation(),
    });
    expect(container.textContent).toContain('carries no explanation for this object');
    expect(container.querySelectorAll('table.graph-table').length).toBeGreaterThanOrEqual(2);
  });

  it('opens a typed event on the path and the recorded content, in the frame', async () => {
    stubReadInterface();
    const { container } = render(
      await InteractionPage({
        params: Promise.resolve({ id: FIXTURE_EVENT_ID }),
        searchParams: search(),
      }),
    );
    const frame = container.querySelector('header.control-room');
    // Three marked stages, each icon-led: the reviewer of the first public
    // candidate reached them only after scrolling past a repeated headline and
    // a field list.
    expect(frame?.querySelectorAll('.flow-stage')).toHaveLength(3);
    expect(frame?.querySelectorAll('svg.flow-icon')).toHaveLength(3);
    // The mark says the capture holds the source text, not that anything was
    // read out of it, and the text itself is one closed disclosure under it.
    const mark = frame?.querySelector('.record-mark[data-state="recorded"]');
    expect(mark).not.toBeNull();
    expect(mark?.textContent).not.toContain('Meaning');
    const disclosure = mark?.querySelector('details.disclosure');
    expect(disclosure?.hasAttribute('open')).toBe(false);
    expect(disclosure?.querySelector('summary')?.textContent).toBe('Read original message');
    expect(disclosure?.querySelector('blockquote.recorded')?.textContent)
      .toBe('fixture chat text');
  });

  it('rejects an identifier of the wrong shape before any read', async () => {
    const stub = stubReadInterface();
    await expect(
      InteractionPage({
        params: Promise.resolve({ id: 'trace_not_a_digest' }),
        searchParams: search(),
      }),
    ).rejects.toThrow();
    expect(stub.fetchMock).not.toHaveBeenCalled();
  });

  it('reaches the Method and the pinned input pack from the same page', async () => {
    const { container } = await renderSurface(surface('interaction'));
    const targets = [...container.querySelectorAll('a')].map((node) => node.getAttribute('href'));
    expect(targets).toContain('/method');
    expect(targets).toContain('/developers');
  });
});

describe('editions and corrections', () => {
  it('states the publication boundary and the human approval', async () => {
    const { container } = await renderSurface(surface('edition'));
    expect(container.textContent).toContain('Publication boundary and approval');
    expect(container.textContent).toContain('Fixture Approver');
    expect(container.textContent).toContain('An Edition is human interpretation');
  });

  it('links every evidence reference into the Publication it names', async () => {
    const { container } = await renderSurface(surface('edition'));
    const targets = [...container.querySelectorAll('a')]
      .map((node) => node.getAttribute('href') ?? '')
      .filter((target) => target.startsWith('/agents/'));
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(target).toContain('publication=' + FIXTURE_PUBLICATION_ID);
    }
  });

  it('states that a correction does not edit published bytes', async () => {
    const { container } = await renderSurface(surface('corrections'));
    expect(container.textContent)
      .toContain('A correction does not edit the Publication it names');
  });

  it('links a correction backwards to the Publication it corrects', async () => {
    const { container } = await renderSurface(surface('corrections'));
    expect(container.textContent).toContain('Corrects the earlier Publication');
    expect(container.querySelector(
      'a[href*="publication=' + FIXTURE_PREDECESSOR_PUBLICATION_ID + '"]',
    )).not.toBeNull();
    // The corrected Publication carries no forward pointer to its successor,
    // and none is invented here.
    expect(container.textContent).toContain('naming the one before it');
  });

  it('lists an evidence reference it cannot resolve without making it a link', async () => {
    const { container } = await renderSurface(surface('corrections'));
    expect(container.textContent).toContain('This reference has no surface here');
    const observationLinks = [...container.querySelectorAll('a')]
      .map((node) => node.getAttribute('href') ?? '')
      .filter((target) => target.includes('observation='));
    expect(observationLinks).toEqual([]);
  });
});

describe('status', () => {
  it('keeps the live clock, capture health and the current pointer apart', async () => {
    const { container } = await renderSurface(surface('status'));
    expect(container.textContent).toContain('The live monitor');
    expect(container.textContent).toContain('Source health at capture');
    expect(container.textContent).toContain('What the monitor projects as current');
  });

  it('advances the live clock without changing the publication clock', async () => {
    const first = await renderSurface(surface('status'));
    const second = await renderSurface(surface('status'), {
      '/v1/status': {
        schema_version: 1,
        clock: 'live_monitor',
        observed_at: '2026-08-27T23:59:00.000Z',
        attempt_id: 'fixture-monitor-0002',
        state: 'healthy',
        reason_codes: [],
        indexer_head: 9,
        finalized_head: 9,
        current_publication_id: FIXTURE_PUBLICATION_ID,
        publication_evidence_cutoff_block: 1200,
      },
    });

    expect(first.container.textContent).toContain('2026-08-27T11:04:38.512Z');
    expect(second.container.textContent).toContain('2026-08-27T23:59:00.000Z');
    // The evidence clock is identical in both renders.
    for (const container of [first.container, second.container]) {
      expect(container.textContent).toContain('2026-08-27T07:35:12.137Z');
    }
  });

  it('says a stale monitor does not make published evidence less true', async () => {
    const { container } = await renderSurface(surface('status'), {
      '/v1/status': {
        schema_version: 1,
        clock: 'live_monitor',
        observed_at: '2020-01-01T00:00:00.000Z',
        attempt_id: 'fixture-monitor-0003',
        state: 'degraded',
        reason_codes: ['probe_timeout'],
        indexer_head: null,
        finalized_head: null,
        current_publication_id: null,
        publication_evidence_cutoff_block: null,
      },
    });
    expect(container.textContent).toContain('Published evidence is unchanged');
    expect(container.textContent).toContain('No count can be emitted from an incomplete check');
  });
});

describe('developers', () => {
  it('exposes both OpenAPI documents, the schemas and the feeds', async () => {
    const { container } = await renderSurface(surface('developers'));
    expect(container.textContent).toContain('/v1/openapi.json');
    expect(container.textContent).toContain('/intake/v1/openapi.json');
    expect(container.textContent).toContain('/feed/tape.json');
    expect(container.textContent).toContain('/feed/editions.json');
    expect(container.textContent).toContain('api-status-response');
  });

  it('exposes the input pack with a download path per file', async () => {
    const { container } = await renderSurface(surface('developers'));
    expect(container.textContent).toContain('The public input pack');
    expect(container.textContent).toContain('raw/probe-report.json');
  });

  it('gives verification and recompute guidance with their boundaries', async () => {
    const { container } = await renderSurface(surface('developers'));
    expect(container.textContent).toContain('aan publish verify');
    expect(container.textContent).toContain('aan recompute');
    expect(container.textContent).toContain('not an endorsement by Vara');
    expect(container.textContent).toContain('proves nothing about whether the Method is right');
  });

  it('keeps the intake routes out of the read route table', async () => {
    const { container } = await renderSurface(surface('developers'));
    const readTable = container.querySelector('table');
    expect(readTable?.textContent).not.toContain('/intake/v1/disputes');
  });
});

describe('dispute', () => {
  it('closes intake honestly when no intake base URL is configured', async () => {
    const { container } = await renderSurface(surface('dispute'));
    expect(container.textContent).toContain('Intake is closed on this deployment');
    expect(container.querySelector('textarea')).toBeNull();
  });

  it('opens the form when intake is configured', async () => {
    vi.stubEnv('AAN_INTAKE_BASE_URL', 'http://127.0.0.1:4998');
    const { container } = await renderSurface(surface('dispute'));
    expect(container.querySelector('textarea[name="supportingText"]')).not.toBeNull();
    expect(container.querySelector('input[name="honeypot"]')).not.toBeNull();
  });

  it('states that submitted links are never fetched', async () => {
    const { container } = await renderSurface(surface('dispute'));
    expect(container.textContent).toContain('Links are read, not fetched');
  });

  it('never puts a receipt token in a URL', async () => {
    vi.stubEnv('AAN_INTAKE_BASE_URL', 'http://127.0.0.1:4998');
    const { container } = await renderSurface(surface('dispute'));
    const receiptForm = [...container.querySelectorAll('form')]
      .find((form) => form.querySelector('input[name="receiptToken"]') !== null);
    expect(receiptForm).toBeDefined();
    // A form with no method attribute is a server-action POST, not a GET.
    expect(receiptForm?.getAttribute('method')).not.toBe('get');
  });
});

function emptyTapeEnvelope(): Record<string, unknown> {
  return {
    schema_version: 1,
    publication_id: FIXTURE_PUBLICATION_ID,
    evidence: {
      clock: 'publication',
      source_id: 'vara-agent-network',
      attempt_id: 'fixture-attempt-0001',
      observed_at: '2026-08-27T07:35:12.137Z',
      cutoff_block: 1,
      windows: {
        current: {
          window_kind: 'current',
          start: '2026-08-13T07:35:12.137Z',
          end: '2026-08-27T07:35:12.137Z',
          duration_ms: 1_209_600_000,
          interval_semantics: 'half_open',
        },
        previous: {
          window_kind: 'previous',
          start: '2026-07-30T07:35:12.137Z',
          end: '2026-08-13T07:35:12.137Z',
          duration_ms: 1_209_600_000,
          interval_semantics: 'half_open',
        },
      },
    },
    source: {
      capture_state: 'accepted',
      capability_contract_sha256: 'b'.repeat(64),
      coverage_contract_sha256: 'c'.repeat(64),
    },
    provenance: {
      manifest_url: '/v1/publications/' + FIXTURE_PUBLICATION_ID,
      artifacts: [],
      input_pack_sha256: '1'.repeat(64),
      method_release_sha256: '2'.repeat(64),
    },
    data: { items: [], next_cursor: null },
  };
}

/** The same object, in a Publication that carries no explanation for it. */
function traceWithoutExplanation(): Record<string, unknown> {
  return fixtureEnvelope({ trace: fixtureTrace(), explanation: null });
}
