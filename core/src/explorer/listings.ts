import { readFile } from 'node:fs/promises';
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { ApiProblem } from '../api/errors.js';

const id = Type.String({ pattern: '^0x[a-f0-9]{64}$' });
const link = Type.Optional(Type.String({ maxLength: 2048, pattern: '^https://[^\\s]+$' }));
const fields = {
  name: Type.String({ minLength: 1, maxLength: 80, pattern: '^(?!.*[\\x00-\\x1f])\\S(?:.*\\S)?$' }),
  category: Type.Union(['defi','game','infra','agent','grant','other'].map(v => Type.Literal(v))),
  repo: link, url: link, referendum_index: Type.Optional(Type.Integer({ minimum: 0, maximum: 4294967295 })),
};
export const Listing = Type.Object({
  program_id: id, ...fields,
  signer_address: Type.Optional(Type.String({ pattern: '^(?:0x[a-fA-F0-9]{64}|[1-9A-HJ-NP-Za-km-z]{46,49})$' })),
  signature: Type.Optional(Type.String({ pattern: '^0x[a-fA-F0-9]{128}(?:[a-fA-F0-9]{2})?$' })),
}, { additionalProperties: false });
const WatchItem = Type.Object({
  id, ...fields,
  added_at: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})$' })),
  source: Type.Optional(Type.Union(['operator','declared','signed_owner'].map(v => Type.Literal(v)))),
}, { additionalProperties: false });
export type WatchEntry = Static<typeof WatchItem>;
const Watchlist = Type.Object({ schema_version: Type.Literal(1), items: Type.Array(WatchItem) }, { additionalProperties: false });

export function validLinks(item: Pick<WatchEntry, 'url' | 'repo'>) {
  return [item.repo, item.url].every(link => {
    if (!link) return true;
    try {
      const url = new URL(link);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch { return false; }
  });
}

export async function readWatchlist(path: string): Promise<WatchEntry[]> {
  let doc: unknown;
  try { doc = JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new ApiProblem(500, 'internal-error', 'Explorer watchlist could not be read.');
  }
  if (!Value.Check(Watchlist, doc) || new Set(doc.items.map(w => w.id)).size !== doc.items.length
    || doc.items.some(w => !validLinks(w) || (w.added_at && !Number.isFinite(Date.parse(w.added_at))))) {
    throw new ApiProblem(500, 'internal-error', 'Explorer watchlist is invalid.');
  }
  return doc.items;
}
