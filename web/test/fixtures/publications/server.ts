import { vi } from 'vitest';

import {
  fixtureCurrentPublication,
  fixtureEnvelope,
  fixtureLiveMonitor,
  FIXTURE_PUBLICATION_ID,
} from './envelope.ts';
import {
  FIXTURE_PARTICIPANT_ID,
  fixtureCorrection,
  fixtureCoverage,
  fixtureDiscovery,
  fixtureEdition,
  fixtureEvents,
  fixtureInputPack,
  fixtureMethod,
  fixtureNetworkCounts,
  fixtureParticipant,
  fixturePrograms,
  fixtureSchemaInventory,
  fixtureSearch,
} from './records.ts';
import { fixtureContextCluster, fixtureExplanation, fixtureTrace } from './trace.ts';

/**
 * A stand-in read interface.
 *
 * Route tests render the real page components, so the pages have to read
 * something. This answers the same paths the generated route table names, with
 * the same envelope shape, so a page under test exercises its real read path,
 * its real parsers and its real states.
 *
 * It is a test double, confined to `test/`. It never runs in a build, and
 * nothing under `app/`, `components/` or `lib/` can import it.
 */

export const FIXTURE_BASE_URL = 'http://127.0.0.1:4999';
export const FIXTURE_INTAKE_BASE_URL = 'http://127.0.0.1:4998';

export type RouteOverrides = Readonly<Record<string, unknown>>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': status === 200 ? 'application/json' : 'application/problem+json',
    },
  });
}

function problem(status: number, detail: string): Response {
  return json(
    {
      type: 'https://aan.tv/problems/fixture',
      title: 'Fixture problem',
      status,
      detail,
      instance: '/fixture',
    },
    status,
  );
}

/** The body this stand-in serves for each read path, before any override. */
function defaultBody(pathname: string, search: URLSearchParams): unknown | undefined {
  if (pathname === '/v1/publications/current') return fixtureCurrentPublication();
  if (pathname === '/v1/status') return fixtureLiveMonitor();
  if (pathname === '/.well-known/aan-tv.json') return fixtureDiscovery();
  if (pathname === '/v1/network') return fixtureEnvelope(fixtureNetworkCounts());
  if (pathname === '/v1/coverage') return fixtureEnvelope(fixtureCoverage());
  if (pathname === '/v1/method') return fixtureEnvelope(fixtureMethod());
  if (pathname === '/v1/schemas') return fixtureEnvelope(fixtureSchemaInventory());
  if (pathname === '/v1/corrections') {
    return fixtureEnvelope({ items: [fixtureCorrection()], next_cursor: null });
  }
  if (pathname === '/v1/editions') {
    return fixtureEnvelope({ items: [fixtureEdition()], next_cursor: null });
  }
  if (pathname.startsWith('/v1/editions/')) return fixtureEnvelope(fixtureEdition());
  if (pathname === '/v1/programs') {
    return fixtureEnvelope({ items: fixturePrograms(), next_cursor: null });
  }
  if (pathname.startsWith('/v1/programs/')) {
    const programId = pathname.slice('/v1/programs/'.length);
    const program = fixturePrograms().find((entry) => entry.program_id === programId);
    return program === undefined ? undefined : fixtureEnvelope(program);
  }
  if (pathname === '/v1/agents') {
    return fixtureEnvelope({ items: [fixtureParticipant()], next_cursor: null });
  }
  if (pathname.startsWith('/v1/agents/')) {
    const agentId = pathname.slice('/v1/agents/'.length);
    return agentId === FIXTURE_PARTICIPANT_ID ? fixtureEnvelope(fixtureParticipant()) : undefined;
  }
  if (pathname === '/v1/events') {
    return fixtureEnvelope({ items: fixtureEvents(), next_cursor: null });
  }
  if (pathname.startsWith('/v1/events/')) {
    const eventId = pathname.slice('/v1/events/'.length);
    const event = fixtureEvents().find((entry) => entry.event_id === eventId);
    return event === undefined ? undefined : fixtureEnvelope(event);
  }
  if (pathname === '/v1/search') return fixtureEnvelope(fixtureSearch(search.get('q') ?? ''));
  if (pathname.startsWith('/v1/traces/')) {
    return fixtureEnvelope({ trace: fixtureTrace(), explanation: fixtureExplanation() });
  }
  if (pathname.startsWith('/v1/context-clusters/')) {
    return fixtureEnvelope({ trace: fixtureContextCluster(), explanation: fixtureExplanation() });
  }
  if (pathname.endsWith('/input-pack')) return fixtureEnvelope(fixtureInputPack());
  return undefined;
}


/**
 * Install a `fetch` double that answers the read interface.
 *
 * `overrides` replaces the body for one pathname, and a `null` override makes
 * that path answer 404, so a test can put one route into a not-found or
 * unavailable state without disturbing the others.
 */
export function stubReadInterface(overrides: RouteOverrides = {}) {
  const calls: string[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.pathname);

    if (Object.prototype.hasOwnProperty.call(overrides, url.pathname)) {
      const override = overrides[url.pathname];
      if (override === null) {
        return Promise.resolve(problem(404, 'This fixture route is absent.'));
      }
      return Promise.resolve(json(override));
    }

    const body = defaultBody(url.pathname, url.searchParams);
    if (body === undefined) {
      return Promise.resolve(problem(404, 'No fixture for ' + url.pathname));
    }
    void init;
    return Promise.resolve(json(body));
  });

  vi.stubEnv('AAN_API_BASE_URL', FIXTURE_BASE_URL);
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

export { FIXTURE_PUBLICATION_ID };
