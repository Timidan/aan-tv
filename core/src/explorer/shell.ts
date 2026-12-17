import type { Edition } from './editions.js';
import { deriveTreasury, findGrant, formatVara, referendumIndex, type TreasurySnapshot } from './treasury.js';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/** Link previews for crawlers that never run the app: the built index.html with this page's title, description and
 *  card written into the tags it already carries, so X, Slack and Telegram read what the page says. A browser gets the
 *  same file and the app renders its own head over these. Nothing here fails a page: an unknown key, an unreadable
 *  capture or an odd query string leaves the file's default tags standing. */
type Capture = { id: string; captured_at: string; derived_json: string };
type Counts = { all?: number; current?: number };
type Entity = {
  handle?: string; registered_at?: number; joined_at?: number;
  interactions_in?: Counts; interactions_out?: Counts; callers_total?: number; distinct_callees_all?: number;
};
type ShellSnapshot = TreasurySnapshot & {
  programs?: Record<string, Entity>; participants?: Record<string, Entity>;
};
type Page = { title: string; description: string; image?: { url: string; alt: string } };

const escapeAttribute = (value: string) => value.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);
const group = (value: number) => Math.round(Number(value) || 0).toLocaleString('en-GB');
const plural = (value: number, word: string) => `${group(value)} ${word}${value === 1 ? '' : 's'}`;
const dateOf = (at: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(at));
// The app's own route key: an id, or the handle lowercased with everything else hyphenated.
const slug = (handle: string) => handle.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');

/** Replace one meta tag's content, matched by its identifying attribute so the order inside the tag does not matter. */
const setContent = (html: string, attribute: 'name' | 'property', key: string, value: string) =>
  html.replace(new RegExp(`<meta[^>]*\\s${attribute}="${key}"[^>]*>`, 'i'), (tag) =>
    tag.replace(/\scontent="[^"]*"/i, () => ` content="${escapeAttribute(value)}"`));
/** twitter:image is not in the built file; X reads og:image without it, Telegram and some readers prefer it named. */
const withTwitterImage = (html: string) => {
  if (/\sname="twitter:image"/i.test(html)) return html;
  const image = /\scontent="([^"]*)"/i.exec(/<meta[^>]*\sproperty="og:image"[^>]*>/i.exec(html)?.[0] ?? '')?.[1];
  return image === undefined ? html : html.replace('</head>', () => `<meta name="twitter:image" content="${image}" />\n  </head>`);
};

function render(html: string, page: Page): string {
  let out = html.replace(/<title>[^<]*<\/title>/i, () => `<title>${escapeAttribute(page.title)}</title>`);
  out = setContent(out, 'property', 'og:title', page.title);
  out = setContent(out, 'name', 'description', page.description);
  out = setContent(out, 'property', 'og:description', page.description);
  out = setContent(out, 'name', 'twitter:title', page.title);
  out = setContent(out, 'name', 'twitter:description', page.description);
  if (page.image) {
    out = setContent(out, 'property', 'og:image', page.image.url);
    out = setContent(out, 'name', 'twitter:image', page.image.url);
    out = setContent(out, 'property', 'og:image:alt', page.image.alt);
  }
  return withTwitterImage(out);
}

export function registerShellRoutes(
  server: FastifyInstance,
  select: (query: Record<string, string>) => Capture,
  options: { web_root: string; public_base_url: string },
  edition: (captureId: string) => Edition | null,
): void {
  const remote = /^https?:\/\//.test(options.web_root);
  const file = remote ? new URL('/index.html', options.web_root).href : join(options.web_root, 'index.html');
  let cached: { mtime: number; html: string } | null = null;
  const shell = async () => {
    // The app hosted elsewhere: its current index.html, re-read each minute so a new deploy's asset names arrive.
    if (remote) {
      if (cached && Date.now() - cached.mtime < 60_000) return cached.html;
      const response = await fetch(file).catch(() => null);
      if (response?.ok) cached = { mtime: Date.now(), html: await response.text() };
      else if (!cached) throw new Error(`App shell unavailable: ${file}`);
      return cached.html;
    }
    const { mtimeMs } = await stat(file);
    if (cached?.mtime !== mtimeMs) cached = { mtime: mtimeMs, html: await readFile(file, 'utf8') };
    return cached.html;
  };
  const card = (name: string, capture: Capture) => `${options.public_base_url}/v1/explorer/cards/${name}.png?capture=${capture.id}`;
  const send = async (request: FastifyRequest, reply: FastifyReply, describe: (capture: Capture, data: ShellSnapshot) => Page | null) => {
    const html = await shell();
    let described: string | null = null;
    try {
      // Not stringQuery: an unknown query parameter on a page URL is a share link, never a bad request.
      const capture = (request.query as Record<string, unknown>).capture;
      const selected = select(typeof capture === 'string' && capture ? { capture } : {});
      const page = describe(selected, JSON.parse(selected.derived_json) as ShellSnapshot);
      if (page) described = render(html, page);
    } catch { /* no capture, or nothing under this key: the file's default tags stand */ }
    // The read API's own policy forbids everything; this page has to load the app, exactly as the static server serves it.
    reply.removeHeader('content-security-policy');
    return reply.type('text/html; charset=utf-8').header('cache-control', 'public, max-age=300').send(described ?? withTwitterImage(html));
  };

  for (const path of ['/board', '/submit']) server.get(path, (request, reply) => send(request, reply, capture => ({
    title: (path === '/board' ? 'Vara Activity Board' : 'List a Vara program or grant deliverable') + ' · AAN-TV',
    description: path === '/board' ? 'Follow observed changes in Vara programs, agents, Vara.eth and Community Treasury funding.'
      : 'Submit a mainnet program or declare a grant deliverable for review on the Vara Activity Board.',
    image: { url: card('board', capture), alt: 'Vara Activity Board' },
  })));

  for (const path of ['/treasury', '/referenda/:index', '/grants/:id']) server.get(path, (request, reply) => send(request, reply, (capture, data) => {
    const t = deriveTreasury(capture, data);
    const { index, id } = request.params as { index?: string; id?: string };
    const grant = id === undefined ? null : findGrant(t, id);
    const refIndex = index === undefined ? grant?.referendum_index : referendumIndex(index);
    const ref = t.referenda.find(r => r.index === refIndex);
    if ((index !== undefined && !ref) || (id !== undefined && !grant)) return null;
    const heading = grant ? 'Grant ' + grant.id : ref ? 'Referendum #' + ref.index : 'Vara Community Treasury';
    const title = [heading, ref?.title, 'AAN-TV'].filter(Boolean).join(' · ');
    const detail = grant ? [grant.status, formatVara(grant.amount_raw), grant.beneficiary]
      : ref ? [ref.state, ref.track_name, ref.amount_raw !== null && formatVara(ref.amount_raw)]
      : ['Free balance ' + formatVara(t.free_raw), plural(t.queued_approvals_count, 'queued approval'), plural(t.deciding_asks_count, 'identified deciding ask')];
    const description = [...detail, 'Finalized block ' + (t.finalized_block ?? 'unavailable')].filter(Boolean).join(' · ');
    return { title, description, image: { url: card(ref ? 'referendum/' + ref.index : 'treasury', capture), alt: ref ? 'Vara referendum #' + ref.index : 'Vara Community Treasury' } };
  }));

  server.get('/editions', (request, reply) => send(request, reply, (capture) => {
    const stored = edition(capture.id);
    return stored ? {
      title: `Edition · ${stored.title} · AAN-TV`, description: stored.lede,
      image: { url: card('edition', capture), alt: `The AAN-TV edition card for ${stored.title}` },
    } : null;
  }));

  for (const [path, kind] of [['programs', 'program'], ['agents', 'participant']] as const) server.get(`/${path}/:key`, (request, reply) => send(request, reply, (capture, data) => {
    const key = (request.params as { key: string }).key;
    const found = Object.entries((kind === 'program' ? data.programs : data.participants) ?? {})
      .find(([id, entity]) => id === key || slug(entity.handle ?? '') === key);
    if (!found) return null;
    const [id, entity] = found;
    const handle = entity.handle || 'unnamed';
    return {
      title: `${handle} · ${kind === 'program' ? 'Program' : 'Participant'} · AAN-TV`,
      description: kind === 'program'
        ? `${plural(entity.interactions_in?.all ?? 0, 'message')} received this season, ${group(entity.interactions_in?.current ?? 0)} in the last 14 days, ${plural(entity.callers_total ?? 0, 'distinct sender')}. Registered ${dateOf(entity.registered_at ?? 0)}.`
        : `${plural(entity.interactions_out?.all ?? 0, 'message')} sent this season, ${group(entity.interactions_out?.current ?? 0)} in the last 14 days, ${plural(entity.distinct_callees_all ?? 0, 'recipient')}. Joined ${dateOf(entity.joined_at ?? 0)}.`,
      image: { url: card(`${kind}/${id}`, capture), alt: `The AAN-TV card for the ${kind} ${handle}` },
    };
  }));

  // No card: what a single record holds is read from the page, not drawn.
  server.get('/interactions/:id', (request, reply) => send(request, reply, () => {
    const hex = (request.params as { id: string }).id.replace(/^[a-z]+:/, '');
    if (!/^0x[a-f0-9]{64}$/.test(hex)) return null;
    return {
      title: `Message ${hex.slice(0, 6)}…${hex.slice(-4)} · AAN-TV`,
      description: 'One recorded message between Vara agents and programs: who sent it, when it happened, and the block that carries it.',
    };
  }));
}
