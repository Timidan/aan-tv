import type { MetadataRoute } from 'next';

import { resolvePublicOriginConfig } from '@/lib/api/config.ts';
import { parseEditionPage } from '@/lib/api/editorial.ts';
import { parseNetworkSnapshot } from '@/lib/api/network.ts';
import { readEvidence, selectPublication } from '@/lib/api/read.ts';

/**
 * The sitemap.
 *
 * The fixed surfaces are listed as written. Every other address is read at
 * request time from the current Publication: one entry per registered
 * application and one per approved Edition. Nothing is baked in, so a
 * Publication that lists a different registry produces a different sitemap
 * with no rebuild. With the read interface unavailable the fixed surfaces are
 * still listed and nothing is invented for the rest.
 */
export const dynamic = 'force-dynamic';

export const SURFACE_PATHS: readonly string[] = [
  '/',
  '/network',
  '/tape',
  '/editions',
  '/method',
  '/coverage',
  '/status',
  '/corrections',
  '/dispute',
  '/developers',
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = resolvePublicOriginConfig();
  const absolute = (path: string): string => (origin.configured ? origin.origin + path : path);

  const entries: MetadataRoute.Sitemap = SURFACE_PATHS.map((path) => ({ url: absolute(path) }));

  const selection = await selectPublication();
  if (selection.state !== 'ok') return entries;
  const promotedAt = selection.value.promotedAt ?? undefined;

  const network = await readEvidence('getNetwork', selection.value, parseNetworkSnapshot);
  if (network.state === 'ok') {
    for (const agent of network.value.data.agents) {
      entries.push({
        url: absolute('/agents/' + encodeURIComponent(agent.programId)),
        ...(promotedAt === undefined ? {} : { lastModified: promotedAt }),
      });
    }
  }

  const editions = await readEvidence('listEditions', selection.value, parseEditionPage);
  if (editions.state === 'ok') {
    for (const edition of editions.value.data.items) {
      entries.push({
        url: absolute('/editions/' + encodeURIComponent(edition.slug)),
        ...(promotedAt === undefined ? {} : { lastModified: promotedAt }),
      });
    }
  }

  return entries;
}
