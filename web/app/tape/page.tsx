import { redirect } from 'next/navigation';

import { href, resolvePageContext, type SearchParams } from '@/lib/api/page-context.ts';

/**
 * The Tape was the generic queued-message feed. Interactions is the one
 * activity surface now, so this address sends a reader there with the pin and
 * the projection intact. It is a route bridge for old links, not a page.
 */

export const dynamic = 'force-dynamic';

export default async function TapePage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}) {
  const context = await resolvePageContext(await searchParams);
  redirect(href('/interactions', context));
}
