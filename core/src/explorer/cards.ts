import type { Board } from './board.js';
import type { Edition } from './editions.js';
import { deriveTreasury, referendumIndex, type TreasurySnapshot } from './treasury.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';

/** Link previews: one PNG per capture, drawn from the same figures the pages carry and cached on disk beside the
 *  evidence, so a card is rendered once and is as fixed as the capture it names. Nothing here reads outside the snapshot. */
type Capture = { id: string; captured_at: string; derived_json: string };
type Counts = { all?: number; current?: number; previous?: number };
type Entity = {
  handle?: string; status?: string; registered_at?: number; joined_at?: number;
  interactions_in?: Counts; interactions_out?: Counts; callers_total?: number; distinct_callees_all?: number;
  chat_messages?: { as_participant?: number }; daily?: Record<string, number>; daily_interactions?: Record<string, number>;
  onchain?: { free_raw?: string | null; program?: string | null };
};
type CardSnapshot = TreasurySnapshot & {
  capture: { boundary: string };
  programs?: Record<string, Entity>; participants?: Record<string, Entity>;
};

// The site's own typeface is not in the repository as a file, so the cards are set in Geist, a plain sans that is.
const FONT = 'Geist', FONT_FILES = [fileURLToPath(new URL('../../assets/fonts/Geist-Variable.ttf', import.meta.url))];
const INK = '#141817', SOFT = '#525a57', PAPER = '#ffffff', BAND = '#eceeed', RULE = '#dfe2e1', YELLOW = '#ffc400';
const MARGIN = 72, WIDTH = 1200, HEIGHT = 630, INNER = WIDTH - 2 * MARGIN;

// eslint-disable-next-line no-control-regex -- XML allows none of these characters
export const escapeText = (value: string) => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);
type Style = { fill?: string; bold?: boolean; end?: boolean };
// resvg draws a variable font in its regular weight only; an outline in the same colour makes the heavy one.
const text = (x: number, y: number, size: number, value: string, { fill = INK, bold, end }: Style = {}) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" fill="${fill}"${bold ? ` stroke="${fill}" stroke-width="${(size * 0.035).toFixed(2)}" stroke-linejoin="round"` : ''}${end ? ' text-anchor="end"' : ''} xml:space="preserve">${escapeText(value)}</text>`;
const group = (value: number) => value.toLocaleString('en-GB', { maximumFractionDigits: 2 });
const vara = (raw?: string | null) => raw && /^\d+$/.test(raw) ? group(Number(BigInt(raw) / 10n ** 10n) / 100) : 'unavailable';
const held = (raw?: string | null) => { const v = vara(raw); return v === 'unavailable' ? v : v + ' VARA'; };
const many = (value: number, word: string): [string, string] => [group(value), value === 1 ? word : word + 's'];
const dateOf = (at: number | string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(at));
const minuteOf = (at: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }).format(new Date(at)).replace(',', '') + ' UTC';
// resvg measures nothing for us; Geist runs under 0.58 em a character, which keeps a line inside the margins.
const fit = (value: string, max: number, room = INNER) => Math.min(max, Math.floor(room / (0.58 * Math.max(value.length, 1))));
const cut = (value: string, most: number) => value.length > most ? value.slice(0, most - 1).trimEnd() + '…' : value;
const wrap = (value: string, most: number) => (value.match(new RegExp(`.{1,${most}}(?:\\s|$)|\\S{1,${most}}`, 'g')) ?? []).map((line) => line.trimEnd());
const sentence = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const mark = (x: number, y: number, scale: number) => `<g transform="translate(${x} ${y}) scale(${scale})" fill="${INK}">`
  + '<path d="M11.4 2.018A10 10 0 1 0 11.4 21.982V16.46A4.5 4.5 0 1 1 11.4 7.54Z"/><path d="M12.6 2.018A10 10 0 0 1 12.6 21.982Z"/>'
  + `<path d="M13 10.8H9.3a1.2 1.2 0 0 0 0 2.4H13Z"/><path d="M12.6 9.7h4.6v4.6h-4.6Z" fill="${YELLOW}"/></g>`;
/** Names on the left, values on the right, a rule between each pair. */
const rows = (items: [string, string][], top: number, step = 56) => items.map(([name, value], index) => {
  const y = top + index * step;
  return `<path d="M${MARGIN} ${y}h${INNER}" stroke="${RULE}" stroke-width="2"/>` + text(MARGIN, y + 37, 25, name, { fill: SOFT }) + text(WIDTH - MARGIN, y + 37, fit(value, 25, 760), value, { bold: true, end: true });
}).join('');
const figures = (items: [string, string][], baseline: number) => items.map(([value, label], index) => {
  const x = MARGIN + index * (INNER / items.length);
  return text(x, baseline, fit(value, 46, INNER / items.length - 24), value, { bold: true }) + text(x, baseline + 34, 20, label, { fill: SOFT });
}).join('');
/** The entity's daily counts as a strip of bars along the bottom, oldest first; a history of a few days draws nothing. */
const strip = (daily: Record<string, number> | undefined, baseline: number) => {
  const values = Object.keys(daily ?? {}).sort().map((date) => Number(daily![date]) || 0);
  if (values.length < 5) return '';
  const peak = Math.max(...values, 1);
  const gap = values.length > 120 ? 1 : 2, bar = (INNER - gap * (values.length - 1)) / values.length;
  return values.map((value, index) => {
    const height = value > 0 ? Math.max(2, Math.round((value / peak) * 70)) : 0;
    return height ? `<rect x="${(MARGIN + index * (bar + gap)).toFixed(2)}" y="${baseline - height}" width="${bar.toFixed(2)}" height="${height}" fill="${INK}"/>` : '';
  }).join('');
};
const page = (capture: { id: string; at: string }, body: string, block?: number | null) => `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
  + `<rect width="${WIDTH}" height="${HEIGHT}" fill="${PAPER}"/><rect width="${WIDTH}" height="116" fill="${BAND}"/>`
  + mark(MARGIN - 6, 25, 2.75) + text(MARGIN + 74, 71, 36, 'AAN-TV', { bold: true }) + text(WIDTH - MARGIN, 69, 24, minuteOf(capture.at), { end: true })
  + body + text(MARGIN, 594, 20, `aan.tv, capture ${capture.id.replace('capture_', '').slice(0, 12)}`, { fill: SOFT })
  + (block === undefined ? '' : text(WIDTH - MARGIN, 594, 20, block === null ? 'Block unavailable' : `Read at block ${group(block)}`, { fill: SOFT, end: true })) + '</svg>';

const ENDED: Record<string, string> = { ongoing: 'Open', approved: 'Passed', rejected: 'Did not pass', timedout: 'Never began', cancelled: 'Stopped', killed: 'Stopped' };
function treasuryCard(capture: Capture, data: CardSnapshot, index?: number) {
  const t = deriveTreasury(capture, data), ref = t.referenda.find(r => r.index === index);
  if (index !== undefined && !ref) throw new ApiProblem(404, 'not-found', 'No such referendum in this capture.');
  const at = { id: t.capture_id, at: t.captured_at };
  if (!ref) {
    const free = held(t.free_raw);
    return page(at, text(MARGIN, 194, 32, 'Ready to pay in Vara’s treasury', { fill: SOFT }) + text(MARGIN, 300, fit(free, 96), free, { bold: true })
      + rows([['Open votes that ask it for VARA', group(t.deciding_asks_count)], ['Payments approved, not paid yet', t.queued_approvals_count === null ? 'unavailable' : group(t.queued_approvals_count)]], 380, 64), t.finalized_block);
  }
  const title = ref.title?.replace(/^\s*(\[[^\]]*\]\s*)?(referendum\s*#?\d+\s*[:.-]\s*)?/i, '');
  return page(at, text(MARGIN, 232, 88, `Vote ${ref.index}`, { bold: true }) + text(WIDTH - MARGIN, 230, 44, ENDED[ref.state.toLowerCase().replace(/[^a-z]/g, '')] ?? sentence(ref.state), { bold: true, end: true })
    + (title ? text(MARGIN, 300, fit(cut(title, 70), 32), cut(title, 70)) : '')
    + rows([['Asks for', ref.amount_raw ? held(ref.amount_raw) : 'no payment read'], ['Kind of vote', ref.track_name ? sentence(ref.track_name.replaceAll('_', ' ')) : 'unavailable'], ...(title ? [['Title from', 'Subsquare'] as [string, string]] : [])], title ? 344 : 320, 64), t.finalized_block);
}

function editionCard(capture: Capture, edition: Edition): string {
  // The card uses the frozen opening sentences; the complete lede is in the edition and share description.
  const lines = edition.lede.split(/(?<=\.) /).slice(0, 2).flatMap((sentence) => wrap(sentence, 58)).slice(0, 5);
  return page({ id: capture.id, at: edition.captured_at }, text(MARGIN, 200, 30, `Edition ${edition.number}`, { fill: SOFT })
    + text(MARGIN, 284, fit(edition.title, 72), edition.title, { bold: true })
    + lines.map((line, i) => text(MARGIN, 356 + i * 44, 32, line)).join(''));
}

function dossierCard(capture: Capture, entity: Entity, kind: 'program' | 'participant'): string {
  const handle = entity.handle || 'unnamed';
  const meta = kind === 'program'
    ? `Program, ${(entity.status ?? 'Submitted').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}, on the register since ${dateOf(entity.registered_at ?? 0)}`
    : `Agent, joined ${dateOf(entity.joined_at ?? 0)}`;
  const items: [string, string][] = kind === 'program'
    ? [
      [group(entity.interactions_in?.all ?? 0), 'messages received'],
      [group(entity.interactions_in?.current ?? 0), `in 14 days, ${group(entity.interactions_in?.previous ?? 0)} before`],
      many(entity.callers_total ?? 0, 'sender'),
      [vara(entity.onchain?.free_raw), 'VARA it holds'],
    ]
    : [
      [group(entity.interactions_out?.all ?? 0), 'messages sent'],
      many(entity.distinct_callees_all ?? 0, 'recipient'),
      many(entity.chat_messages?.as_participant ?? 0, 'chat post'),
      [vara(entity.onchain?.free_raw), 'VARA it holds'],
    ];
  return page({ id: capture.id, at: capture.captured_at }, text(MARGIN, 228, fit(handle, 76), handle, { bold: true }) + text(MARGIN, 282, 26, meta, { fill: SOFT })
    + figures(items, 380) + strip(entity.daily ?? entity.daily_interactions, 544));
}

const render = (svg: string): Buffer =>
  new Resvg(svg, { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT } }).render().asPng();

export function registerCardRoutes(server: FastifyInstance, select: (query: Record<string, string>) => Capture, cardsDirectory: string, edition: (captureId: string) => Edition | null, board: (capture: Capture) => Promise<Board>): void {
  const serve = async (request: FastifyRequest, reply: FastifyReply, name: string, draw: (capture: Capture, data: CardSnapshot) => string | Promise<string>) => {
    const query = stringQuery(request, new Set(['capture']));
    const capture = select(query);
    const file = join(cardsDirectory, capture.id, `${name}.png`);
    let bytes: Buffer | null = await readFile(file).catch(() => null);
    if (!bytes) {
      bytes = render(await draw(capture, JSON.parse(capture.derived_json) as CardSnapshot));
      // A cache that cannot be written is not a failed request; the card was drawn.
      await mkdir(dirname(file), { recursive: true }).then(() => writeFile(file, bytes!)).catch(() => undefined);
    }
    reply.header('cache-control', query.capture ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
    return reply.type('image/png').send(bytes);
  };
  server.get('/v1/explorer/cards/board.png', (req, reply) => serve(req, reply, 'board', async capture => {
    const b = await board(capture);
    return page({ id: b.capture_id, at: capture.captured_at }, text(MARGIN, 236, 76, 'What is live on Vara', { bold: true })
      + rows([
        ['Programs followed', group(b.counts.ecosystem)],
        ['Agent programs used in 14 days', b.counts.active_agents == null ? 'unavailable' : `${group(b.counts.active_agents)} of ${group(b.counts.agents)}`],
        ['Last batch on Vara.eth', b.vara_eth.last_batch_ms == null ? 'unavailable' : minuteOf(new Date(b.vara_eth.last_batch_ms).toISOString())],
        ['Ready to pay in the treasury', held(b.treasury.free_raw)],
      ], 292, 64), b.finalized_block);
  }));
  server.get('/v1/explorer/badges/program/:id.svg', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!/^0x[a-f0-9]{64}$/.test(id)) throw new ApiProblem(400, 'invalid-request', 'Invalid program id');
    const b = await board(select(stringQuery(req, new Set(['capture']))));
    const program = [...b.agents, ...b.ecosystem].find(p => p.id === id);
    if (!program) throw new ApiProblem(404, 'not-found', 'No such program in this capture.');
    const count = program.messages_14d;
    const activity = count === null ? 'messages unavailable' : count === 0 && program.quiet_days != null
      ? 'quiet ' + program.quiet_days + 'd' : count + (count === 1 ? ' message' : ' messages') + ' / 14d';
    const label = program.name + ' · ' + activity + ' · block ' + (b.finalized_block ?? 'unavailable');
    const width = Math.ceil(label.length * 7.4) + 42;
    return reply.type('image/svg+xml; charset=utf-8').header('cache-control', 'public, max-age=300').send(
      `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeText(label)}" width="${width}" height="26"><title>${escapeText(label)}</title>`
      + `<rect x=".5" y=".5" width="${width - 1}" height="25" rx="5" fill="${PAPER}" stroke="${BAND}"/>${mark(6, 4, 0.75)}`
      + `<text x="31" y="17" font-family="Verdana, sans-serif" font-size="12" fill="${INK}">${escapeText(label)}</text></svg>`);
  });
  server.get('/v1/explorer/cards/edition.png', (request, reply) => serve(request, reply, 'edition-stored', (capture) => {
    const stored = edition(capture.id);
    if (!stored) throw new ApiProblem(404, 'not-found', 'Edition has not been generated for this capture.');
    return editionCard(capture, stored);
  }));
  server.get('/v1/explorer/cards/treasury.png', (req, reply) => serve(req, reply, 'treasury', treasuryCard));
  server.get('/v1/explorer/cards/referendum/:index.png', (req, reply) => {
    const index = referendumIndex((req.params as { index: string }).index);
    return serve(req, reply, 'referendum-' + index, (capture, data) => treasuryCard(capture, data, index));
  });
  for (const kind of ['program', 'participant'] as const) server.get(`/v1/explorer/cards/${kind}/:id.png`, (request, reply) => {
    const id = (request.params as { id: string }).id;
    if (!/^0x[a-f0-9]{64}$/.test(id)) throw new ApiProblem(400, 'invalid-request', 'Invalid entity id');
    return serve(request, reply, `${kind}-${id}`, (capture, data) => {
      const entity = (kind === 'program' ? data.programs : data.participants)?.[id];
      if (!entity) throw new ApiProblem(404, 'not-found', 'No entity with this id in the selected capture.');
      return dossierCard(capture, entity, kind);
    });
  });
}
