import { afterEach, describe, expect, it, vi } from 'vitest';

import { generateMetadata as agentMetadata } from '@/app/agents/[agentId]/page.tsx';
import { metadata as coverageMetadata } from '@/app/coverage/page.tsx';
import { generateMetadata as editionMetadata } from '@/app/editions/[slug]/page.tsx';
import { generateMetadata as interactionMetadata } from '@/app/interactions/[id]/page.tsx';
import { generateMetadata as programMetadata } from '@/app/programs/[programId]/page.tsx';
import { metadata as homeMetadata } from '@/app/page.tsx';
import { metadata as networkMetadata } from '@/app/network/page.tsx';
import robots from '@/app/robots.ts';
import sitemap, { SURFACE_PATHS } from '@/app/sitemap.ts';
import { resolvePublicOriginConfig } from '@/lib/api/config.ts';
import { rootMetadata, SITE_NAME, surfaceMetadata } from '@/lib/seo/metadata.ts';
import {
  FIXTURE_EDITION_SLUG,
  FIXTURE_EVENT_ID,
  FIXTURE_PARTICIPANT_ID,
  FIXTURE_PROGRAM_A,
  FIXTURE_TRACE_ID,
} from '@/test/fixtures/publications/records.ts';
import { stubReadInterface } from '@/test/fixtures/publications/server.ts';

/**
 * What a tab, a search result and a pasted link say about a surface.
 *
 * Titles and descriptions are written, never read: no figure from the
 * evidence may reach a share card, where it would be cached and later
 * disagree with the Publication a reader lands on.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the public origin', () => {
  it('is configuration, never a constant', () => {
    expect(resolvePublicOriginConfig({})).toMatchObject({ configured: false, reason: 'not_configured' });
    expect(resolvePublicOriginConfig({ AAN_WEB_BASE_URL: 'aan.example' }))
      .toMatchObject({ configured: false, reason: 'invalid_base_url' });
    expect(resolvePublicOriginConfig({ AAN_WEB_BASE_URL: 'https://aan.example/' }))
      .toEqual({ configured: true, origin: 'https://aan.example' });
  });

  it('sets the metadata base only when configured', () => {
    expect(rootMetadata({}).metadataBase).toBeUndefined();
    expect(rootMetadata({ AAN_WEB_BASE_URL: 'https://aan.example' }).metadataBase?.href)
      .toBe('https://aan.example/');
  });
});

describe('surface metadata', () => {
  it('names every surface and gives it a canonical without a query', () => {
    expect(rootMetadata({}).title).toEqual({ default: SITE_NAME, template: '%s · ' + SITE_NAME });
    expect(homeMetadata.title).toEqual({ absolute: SITE_NAME });
    expect(homeMetadata.alternates?.canonical).toBe('/');
    expect(networkMetadata.title).toBe('Network');
    expect(networkMetadata.alternates?.canonical).toBe('/network');
    expect(networkMetadata.openGraph).toMatchObject({
      url: '/network',
      siteName: SITE_NAME,
      images: [{ url: '/brand/share.png', width: 1200, height: 630 }],
    });
    expect(coverageMetadata.title).toBe('Coverage');
    expect(typeof networkMetadata.description).toBe('string');
  });

  it('carries no figure read from the evidence', () => {
    const written = surfaceMetadata({ title: 'Network', path: '/network', description: 'x' });
    expect(written.title).toBe('Network');
    expect(written.description).toBe('x');
    // A window length is written; a count of anything would have to be read.
    expect(String(networkMetadata.description)).not.toMatch(/\b(?!14\b)\d+\b/);
    expect(String(coverageMetadata.description)).not.toMatch(/\b\d+\b/);
  });

  it('addresses a record by its identifier and nothing else', async () => {
    const agent = await agentMetadata({ params: Promise.resolve({ agentId: FIXTURE_PARTICIPANT_ID }) });
    expect(agent.title).toMatch(/^Agent 0x/);
    expect(agent.alternates?.canonical).toBe('/agents/' + FIXTURE_PARTICIPANT_ID);

    const program = await programMetadata({ params: Promise.resolve({ programId: FIXTURE_PROGRAM_A }) });
    expect(program.title).toMatch(/^Program 0x/);
    expect(program.alternates?.canonical).toBe('/programs/' + FIXTURE_PROGRAM_A);

    const record = await interactionMetadata({ params: Promise.resolve({ id: FIXTURE_TRACE_ID }) });
    expect(record.title).toMatch(/^Record trace_/);
    expect(record.alternates?.canonical).toBe('/interactions/' + FIXTURE_TRACE_ID);

    const event = await interactionMetadata({ params: Promise.resolve({ id: FIXTURE_EVENT_ID }) });
    expect(event.title).toMatch(/^Event event_/);
    expect(event.alternates?.canonical).toBe('/interactions/' + FIXTURE_EVENT_ID);

    const edition = await editionMetadata({ params: Promise.resolve({ slug: FIXTURE_EDITION_SLUG }) });
    expect(edition.title).toBe('Edition ' + FIXTURE_EDITION_SLUG);
    expect(edition.alternates?.canonical).toBe('/editions/' + FIXTURE_EDITION_SLUG);
  });
});

describe('crawl files', () => {
  it('allows every surface, hides query variants, and names the sitemap only with an origin', () => {
    vi.stubEnv('AAN_WEB_BASE_URL', '');
    const bare = robots();
    expect(bare.rules).toEqual([
      { userAgent: '*', allow: '/', disallow: ['/search', '/*?*publication=', '/*?*view='] },
    ]);
    expect(bare.sitemap).toBeUndefined();

    vi.stubEnv('AAN_WEB_BASE_URL', 'https://aan.example');
    expect(robots().sitemap).toBe('https://aan.example/sitemap.xml');
  });

  it('lists the surfaces and one address per program, participant and Edition, read at request time', async () => {
    stubReadInterface();
    vi.stubEnv('AAN_WEB_BASE_URL', 'https://aan.example');
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);
    for (const path of SURFACE_PATHS) expect(urls).toContain('https://aan.example' + path);
    expect(urls).toContain('https://aan.example/programs/' + FIXTURE_PROGRAM_A);
    expect(urls).toContain('https://aan.example/agents/' + FIXTURE_PARTICIPANT_ID);
    expect(urls).toContain('https://aan.example/editions/' + FIXTURE_EDITION_SLUG);
    expect(urls.every((url) => !url.includes('?'))).toBe(true);
  });

  it('still lists the surfaces when nothing can be read', async () => {
    stubReadInterface({ '/v1/publications/current': null });
    vi.stubEnv('AAN_WEB_BASE_URL', '');
    const entries = await sitemap();
    expect(entries.map((entry) => entry.url)).toEqual([...SURFACE_PATHS]);
  });
});
