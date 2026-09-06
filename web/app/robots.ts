import type { MetadataRoute } from 'next';

import { resolvePublicOriginConfig } from '@/lib/api/config.ts';

/**
 * Crawl rules.
 *
 * Every surface is public and may be indexed. A pinned Publication and a
 * developer projection are readings of the same page, so the query variants
 * and search results are kept out of the index and the canonical on each page points at the plain
 * address. The sitemap is only announced when the public origin is configured,
 * because a sitemap URL has to be absolute.
 */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  const origin = resolvePublicOriginConfig();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/search', '/*?*publication=', '/*?*view='] }],
    ...(origin.configured ? { sitemap: origin.origin + '/sitemap.xml' } : {}),
  };
}
