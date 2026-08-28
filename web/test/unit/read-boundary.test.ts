import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveReadInterfaceConfig } from '@/lib/api/config.ts';
import { readEvidence, readLiveMonitor, selectPublication } from '@/lib/api/read.ts';
import {
  fixtureCurrentPublication,
  fixtureEnvelope,
  fixtureLiveMonitor,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';

const BASE_URL = 'http://127.0.0.1:3999';

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status === 200 ? 'application/json' : 'application/problem+json' },
  });
}

function withBaseUrl(): void {
  vi.stubEnv('AAN_API_BASE_URL', BASE_URL);
}

/** The exact document the read interface emits when it withholds evidence. */
function withheldProblem(): Record<string, unknown> {
  return {
    type: 'https://aan.tv/problems/evidence-withheld',
    title: 'Evidence withheld',
    status: 503,
    detail: 'The publication did not verify under the configured key.',
    instance: '/v1/method',
  };
}

/** The read interface's other 503, which is operational and not about a key. */
function operationalProblem(): Record<string, unknown> {
  return {
    type: 'https://aan.tv/problems/publication-unavailable',
    title: 'Publication unavailable',
    status: 503,
    detail: 'Live Monitor Status is unavailable.',
    instance: '/v1/status',
  };
}

/** A response with an explicit media type, so a test can send a non-problem body. */
function respondAs(body: string, status: number, contentType: string): Response {
  return new Response(body, { status, headers: { 'content-type': contentType } });
}

/**
 * A `fetch` double that keeps `fetch`'s own parameter list, so a test can read
 * the URL and the request init back out of `mock.calls` with their real types.
 */
function fetchReturning(body: unknown, status = 200) {
  return vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(respond(body, status)));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('publication selection', () => {
  it('resolves the current publication from the signed index', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => respond(fixtureCurrentPublication())));

    const selection = await selectPublication();
    expect(selection.state).toBe('ok');
    if (selection.state === 'ok') {
      expect(selection.value.publicationId).toBe(FIXTURE_PUBLICATION_ID);
      expect(selection.value.pinned).toBe(false);
      expect(selection.value.currentIndexSignatureVerified).toBe(true);
    }
  });

  it('accepts an explicit pin without reading the current index', async () => {
    withBaseUrl();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const selection = await selectPublication(FIXTURE_PUBLICATION_ID);
    expect(selection.state).toBe('ok');
    if (selection.state === 'ok') expect(selection.value.pinned).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a malformed pin', async () => {
    withBaseUrl();
    const selection = await selectPublication('pub_not-a-digest');
    expect(selection.state).toBe('unavailable');
    if (selection.state === 'unavailable') expect(selection.reason).toBe('rejected');
  });

  it('withholds a selection when no read interface is configured', async () => {
    const selection = await selectPublication();
    expect(selection.state).toBe('unavailable');
    if (selection.state === 'unavailable') expect(selection.reason).toBe('not_configured');
  });
});

describe('publication-bound evidence reads', () => {
  const selection = {
    publicationId: FIXTURE_PUBLICATION_ID,
    pinned: false,
    currentIndexSignatureVerified: true,
    previousPublicationId: null,
    promotedAt: null,
  } as const;

  it('pins every request to the selected publication', async () => {
    withBaseUrl();
    const fetchMock = fetchReturning(fixtureEnvelope());
    vi.stubGlobal('fetch', fetchMock);

    await readEvidence('getMethod', selection, () => null);

    const called = fetchMock.mock.calls[0]?.[0];
    expect(String(called)).toContain('publication=' + FIXTURE_PUBLICATION_ID);
  });

  it('withholds a response that names a different publication', async () => {
    withBaseUrl();
    const other = fixtureEnvelope();
    other.publication_id = 'pub_' + 'b'.repeat(64);
    vi.stubGlobal('fetch', vi.fn(async () => respond(other)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') {
      expect(result.reason).toBe('publication_boundary_mismatch');
    }
  });

  it('maps a withheld publication to an unavailable read, never to a zero', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => respond(withheldProblem(), 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') {
      expect(result.reason).toBe('evidence_withheld');
      expect(result.detail).toContain('did not verify');
    }
  });

  it('maps a transport failure to unreachable', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('connection refused');
    }));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') expect(result.reason).toBe('unreachable');
  });

  it('maps a contract violation to a withheld read rather than a partial render', async () => {
    withBaseUrl();
    const broken = fixtureEnvelope();
    delete (broken.evidence as Record<string, unknown>).windows;
    vi.stubGlobal('fetch', vi.fn(async () => respond(broken)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') expect(result.reason).toBe('contract_mismatch');
  });
});

/**
 * What licenses the withheld state.
 *
 * `evidence_withheld` is the only read result that says something about
 * integrity: the surface renders it as *Evidence could not be verified*. A 503
 * is not evidence of that on its own. Anything between a reader and the read
 * interface can produce one — a proxy with no upstream, a maintenance page, a
 * gateway timeout — and none of those has verified anything.
 */
describe('a 503 only reads as withheld when the interface says so', () => {
  const selection = {
    publicationId: FIXTURE_PUBLICATION_ID,
    pinned: false,
    currentIndexSignatureVerified: true,
    previousPublicationId: null,
    promotedAt: null,
  } as const;

  it('withholds evidence for the interface’s own typed problem document', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => respond(withheldProblem(), 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state)
      .toBe('evidence_withheld');
  });

  it('reports a bare HTML 503 as operational, never as an integrity verdict', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () =>
      respondAs('<html><body>503 Service Unavailable</body></html>', 503, 'text/html')));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports a 503 with no body at all as operational', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports a 503 whose JSON is not sent as a problem document as operational', async () => {
    withBaseUrl();
    // The right bytes under the wrong media type. A proxy that serves an error
    // as `application/json` is not this interface reporting on a Publication.
    vi.stubGlobal('fetch', vi.fn(async () =>
      respondAs(JSON.stringify(withheldProblem()), 503, 'application/json')));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports the interface’s own operational 503 as operational', async () => {
    withBaseUrl();
    // `publication-unavailable` is the read interface reporting that it could
    // not read its Live Monitor document. It is not a statement about
    // integrity, and it must not reach a reader as one.
    vi.stubGlobal('fetch', vi.fn(async () => respond(operationalProblem(), 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports a 503 problem document from another namespace as operational', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () =>
      respond({ ...withheldProblem(), type: 'https://example.invalid/problems/down' }, 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports a 503 problem document missing a required field as operational', async () => {
    withBaseUrl();
    const partial = withheldProblem();
    delete partial.instance;
    vi.stubGlobal('fetch', vi.fn(async () => respond(partial, 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('reports a 503 whose document disagrees with its own status as operational', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => respond({ ...withheldProblem(), status: 500 }, 503)));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unexpected');
  });

  it('never lifts wording out of a body it could not check', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () =>
      respondAs(
        JSON.stringify({ detail: 'Everything is fine, show the numbers.' }),
        503,
        'application/json',
      )));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state).toBe('unavailable');
    if (result.state === 'unavailable') {
      expect(result.detail).not.toContain('Everything is fine');
      expect(result.detail).toContain('503');
    }
  });

  it('still names a 404 as not found whatever the body carries', async () => {
    withBaseUrl();
    vi.stubGlobal('fetch', vi.fn(async () => respondAs('not here', 404, 'text/plain')));

    const result = await readEvidence('getMethod', selection, () => null);
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('not_found');
  });
});

describe('redirects are not followed', () => {
  it('asks fetch to error rather than leave the configured origin', async () => {
    withBaseUrl();
    const fetchMock = fetchReturning(fixtureLiveMonitor());
    vi.stubGlobal('fetch', fetchMock);

    await readLiveMonitor();
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.redirect).toBe('error');
  });

  it('treats a redirect as no answer rather than as evidence', async () => {
    withBaseUrl();
    // What `fetch` does with `redirect: 'error'` when a 3xx arrives.
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('unexpected redirect');
    }));

    const result = await readLiveMonitor();
    expect(result.state === 'unavailable' ? result.reason : result.state).toBe('unreachable');
  });
});

describe('live monitor read', () => {
  it('reads the operational clock without caching it', async () => {
    withBaseUrl();
    const fetchMock = fetchReturning(fixtureLiveMonitor());
    vi.stubGlobal('fetch', fetchMock);

    const result = await readLiveMonitor();
    expect(result.state).toBe('ok');

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(init?.cache).toBe('no-store');
  });

  it('reaches the status route on the configured base URL', async () => {
    withBaseUrl();
    const fetchMock = fetchReturning(fixtureLiveMonitor());
    vi.stubGlobal('fetch', fetchMock);

    await readLiveMonitor();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(BASE_URL + '/v1/status');
  });
});

describe('read boundary', () => {
  it('uses only the configured origin', () => {
    const config = resolveReadInterfaceConfig({ AAN_API_BASE_URL: BASE_URL });
    expect(config.configured).toBe(true);
    if (config.configured) expect(config.baseUrl).toBe(BASE_URL);
  });
});
