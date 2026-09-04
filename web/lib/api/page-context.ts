import 'server-only';

import { audienceFromQuery, type AudienceKind } from '@/lib/explanation/model.ts';

import { resolveReadInterfaceConfig } from './config.ts';
import type { LiveMonitorClock, PublicationSelection } from './model.ts';
import { readLiveMonitor, selectPublication } from './read.ts';
import type { ReadResult } from './result.ts';

/**
 * What every evidence surface resolves before it reads anything.
 *
 * The order matters and is the same on every page: choose one Publication,
 * then read the separate Live Monitor clock, then read evidence pinned to the
 * chosen Publication. A page that reversed this could show a monitor time next
 * to evidence from a Publication the monitor never mentioned.
 *
 * The monitor read never blocks or changes the evidence read. They are two
 * clocks, and a page renders whichever of them it managed to read.
 */

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

export type PageContext = {
  readonly audience: AudienceKind;
  /** The Publication a caller pinned through `?publication=`, if any. */
  readonly pin: string | undefined;
  /** Reference instant for monitor age only. Never applied to evidence. */
  readonly now: Date;
  readonly monitorMaxAgeMs: number;
  readonly selection: ReadResult<PublicationSelection>;
  readonly monitor: ReadResult<LiveMonitorClock>;
};

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

/** Read one string search parameter, ignoring a repeated one after the first. */
export function param(params: SearchParams, name: string): string | undefined {
  const value = first(params[name]);
  return value === undefined || value === '' ? undefined : value;
}

export async function resolvePageContext(params: SearchParams): Promise<PageContext> {
  const config = resolveReadInterfaceConfig();
  const pin = param(params, 'publication');
  const selection = await selectPublication(pin);
  const monitor = await readLiveMonitor();
  return {
    audience: audienceFromQuery(param(params, 'view')),
    pin,
    now: new Date(),
    monitorMaxAgeMs: config.configured ? config.monitorMaxAgeMs : 0,
    selection,
    monitor,
  };
}

/**
 * Carry the current Publication and audience across a link.
 *
 * Navigating between surfaces must not silently move a reader from a pinned
 * Publication to whatever is current, so a pin travels with every internal
 * link. The audience travels too, so a projection survives navigation.
 */
export function href(
  path: string,
  context: Pick<PageContext, 'pin' | 'audience'>,
  extra: Readonly<Record<string, string>> = {},
  /**
   * A place inside the target surface, without the `#`. It is appended after
   * the query, which is where a fragment belongs: written by hand before the
   * query it silently becomes part of the last parameter's value.
   */
  fragment?: string,
): string {
  const query = new URLSearchParams();
  if (context.pin !== undefined) query.set('publication', context.pin);
  if (context.audience === 'developer') query.set('view', 'developer');
  for (const [name, value] of Object.entries(extra)) query.set(name, value);
  const search = query.toString();
  const address = search === '' ? path : path + '?' + search;
  return fragment === undefined ? address : address + '#' + fragment;
}
