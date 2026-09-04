import type { Metadata } from 'next';

import { resolvePublicOriginConfig } from '@/lib/api/config.ts';

/**
 * Page metadata: what a tab, a search result and a pasted link say about a
 * surface before anyone opens it.
 *
 * Titles and descriptions here are written, not read. They name what a surface
 * is and never carry a figure from the evidence, so a cached share card can
 * never disagree with the Publication a reader lands on. The one exception is
 * an identifier that is part of the address itself.
 */

export const SITE_NAME = 'AAN-TV';

export const SITE_DESCRIPTION =
  'An independent public record of what is observably happening among Vara’s registered agents. Not an official Vara product.';

/**
 * The one share card, a static brand asset. It is the same for every surface
 * because a card that carried a reading would be cached by the first scraper
 * and shown long after the Publication moved on.
 */
export const SHARE_IMAGE = {
  url: '/brand/share.png',
  width: 1200,
  height: 630,
  alt: 'AAN-TV. Observe, explain, and prove.',
} as const;

/** Every surface title ends in the site name; the home page is the site name. */
const TITLE_TEMPLATE = '%s · ' + SITE_NAME;

/**
 * The root metadata. `metadataBase` comes from configuration so this build
 * carries no hostname; without it every URL below stays root-relative.
 */
export function rootMetadata(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Metadata {
  const origin = resolvePublicOriginConfig(env);
  return {
    ...(origin.configured ? { metadataBase: new URL(origin.origin) } : {}),
    title: { default: SITE_NAME, template: TITLE_TEMPLATE },
    description: SITE_DESCRIPTION,
    icons: { icon: '/brand/favicon.svg' },
    openGraph: { type: 'website', siteName: SITE_NAME, url: '/', images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image' },
  };
}

/**
 * Metadata for one surface. The canonical is the surface path with no query,
 * so a pinned Publication or a developer projection resolves to the same
 * address as the plain reading rather than indexing as a second page.
 */
export function surfaceMetadata({
  title,
  description,
  path,
}: {
  readonly title: string;
  readonly description: string;
  readonly path: string;
}): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: SITE_NAME, url: path, images: [SHARE_IMAGE] },
  };
}
