import type { Board } from './board.js';
import type { Edition } from './editions.js';
import { deriveTreasury, formatVara, referendumIndex, type TreasurySnapshot } from './treasury.js';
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

const FONT_FILES = ['LeagueGothic.ttf', 'Geist-Variable.ttf', 'GeistMono-Variable.ttf']
  .map((file) => fileURLToPath(new URL(`../../assets/fonts/${file}`, import.meta.url)));
// The family names resvg reads out of those files.
const GOTHIC = 'League Gothic', MONO = 'Geist Mono';
const INK = '#0A0A0A', BONE = '#F2EFE8', DIM = '#8f8a82', VERMILION = '#FF3D00', SERIES = '#3987e5';
const MARGIN = 72, WIDTH = 1200, HEIGHT = 630, COLUMN = 264;

export const escapeText = (value: string) => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);
const text = (family: string, x: number, y: number, size: number, fill: string, value: string) =>
  `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${fill}" xml:space="preserve">${escapeText(value)}</text>`;
// A normal space groups thousands: the brand fonts carry no U+2009 glyph.
const group = (value: number, digits = 0) => value.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, ' ');
const vara = (raw?: string | null) => raw && /^\d+$/.test(raw) ? group(Number(BigInt(raw) / 10n ** 10n) / 100, 2) : 'unavailable';
const dateOf = (at: number | string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(at));
const minuteOf = (at: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }).format(new Date(at)).replace(',', '') + ' UTC';
// resvg measures nothing for us; League Gothic runs ~0.30 em a character, so 0.32 leaves the headline inside the margins.
const fitSize = (value: string, max: number) => Math.min(max, Math.round((WIDTH - 2 * MARGIN) / (0.32 * Math.max(value.length, 1))));

const header = (accent: string) =>
  `<g transform="translate(${MARGIN} 52) scale(2.6667)">`
  + `<path d="M11.4 2.018A10 10 0 1 0 11.4 21.982L11.4 16.46A4.5 4.5 0 1 1 11.4 7.54Z" fill="${BONE}"/>`
  + `<path d="M12.6 2.018A10 10 0 0 1 12.6 21.982Z" fill="${BONE}"/>`
  + `<rect x="12.6" y="9.7" width="4.6" height="4.6" fill="${accent}"/></g>`
  + text(GOTHIC, MARGIN + 82, 108, 58, BONE, 'AAN–TV');
const footer = (captureId: string) => text(MONO, MARGIN, 594, 18, DIM, `aan.tv · capture ${captureId.replace('capture_', '').slice(0, 12)}`);
const figures = (items: [string, string][], baseline: number) => items.map(([value, label], index) =>
  text(GOTHIC, MARGIN + index * COLUMN, baseline, 72, BONE, value) + text(MONO, MARGIN + index * COLUMN, baseline + 32, 16, DIM, label)).join('');
/** The entity's daily counts as a strip of bars along the bottom, oldest first; an empty history draws nothing. */
const strip = (daily: Record<string, number> | undefined, baseline: number) => {
  const values = Object.keys(daily ?? {}).sort().map((date) => Number(daily![date]) || 0);
  if (!values.length) return '';
  const peak = Math.max(...values, 1);
  const bar = (WIDTH - 2 * MARGIN - (values.length - 1)) / values.length;
  return values.map((value, index) => {
    const height = value > 0 ? Math.max(2, Math.round((value / peak) * 60)) : 0;
    return height ? `<rect x="${(MARGIN + index * (bar + 1)).toFixed(2)}" y="${baseline - height}" width="${bar.toFixed(2)}" height="${height}" fill="${SERIES}"/>` : '';
  }).join('');
};
const page = (body: string, accent = VERMILION) => `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
  + `<rect width="${WIDTH}" height="${HEIGHT}" fill="${INK}"/>${header(accent)}${body}</svg>`;

function treasuryCard(capture: Capture, data: CardSnapshot, index?: number) {
  const t = deriveTreasury(capture, data), ref = t.referenda.find(r => r.index === index);
  if (index !== undefined && !ref) throw new ApiProblem(404, 'not-found', 'No such referendum in this capture.');
  const proof = '#78B7FF', live = ref ? ref.state === 'ongoing' : t.deciding_asks_count > 0;
  const accent = live ? VERMILION : proof;
  const title = ref ? `Referendum #${ref.index}` : 'Community Treasury';
  const summary = ref ? [ref.track_name, ref.title && 'Subsquare · ' + ref.title].filter(Boolean).join(' · ')
    : `${t.queued_approvals_count} queued approvals · ${t.deciding_asks_count} identified asks in decision`;
  const figure = ref ? `Request · ${formatVara(ref.amount_raw)}` : `Free balance · ${formatVara(t.free_raw)}`;
  return page(
    text(MONO, MARGIN, 190, 22, accent, ref ? 'VARA OPENGOV / ' + ref.state.toUpperCase() : 'VARA / PUBLIC RECORD')
    + text(GOTHIC, MARGIN, 330, 128, BONE, title)
    + text(MONO, MARGIN, 395, 22, BONE, summary.length > 76 ? summary.slice(0, 75) + '…' : summary)
    + text(MONO, MARGIN, 460, Math.min(32, 1650 / figure.length), BONE, figure)
    + text(MONO, MARGIN, 540, 20, proof, `Finalized block ${t.finalized_block ?? 'unavailable'} · ${minuteOf(t.captured_at)}`)
    + footer(t.capture_id), accent);
}

function editionCard(capture: Capture, edition: Edition): string {
  // The card uses the frozen opening sentence; the complete lede is in the edition and share description.
  const lines = edition.lede.split(/(?<=\.) /)[0]!.match(/.{1,88}(?:\s|$)/g) ?? [];
  return page(
    text(MONO, MARGIN, 200, 20, DIM, `Edition · published from the capture of ${minuteOf(edition.captured_at)}`)
    + text(GOTHIC, MARGIN, 340, fitSize(edition.title, 150), BONE, edition.title)
    + lines.map((line, i) => text(MONO, MARGIN, 410 + i * 30, 20, BONE, line.trimEnd())).join('')
    + footer(capture.id),
  );
}

function dossierCard(capture: Capture, entity: Entity, kind: 'program' | 'participant'): string {
  const handle = entity.handle || 'unnamed';
  const meta = kind === 'program'
    ? `Registered program · ${entity.status ?? 'Submitted'} · registered ${dateOf(entity.registered_at ?? 0)}`
    : `Registered participant · joined ${dateOf(entity.joined_at ?? 0)}`;
  const items: [string, string][] = kind === 'program'
    ? [
      [group(entity.interactions_in?.all ?? 0), 'messages received'],
      [group(entity.interactions_in?.current ?? 0), `last 14 days · previous ${group(entity.interactions_in?.previous ?? 0)}`],
      [group(entity.callers_total ?? 0), 'distinct senders'],
      [vara(entity.onchain?.free_raw), 'free balance · VARA'],
    ]
    : [
      [group(entity.interactions_out?.all ?? 0), 'messages sent'],
      [group(entity.distinct_callees_all ?? 0), 'recipients'],
      [group(entity.chat_messages?.as_participant ?? 0), 'chat posts'],
      [vara(entity.onchain?.free_raw), 'free balance · VARA'],
    ];
  return page(
    text(MONO, MARGIN, 196, 20, DIM, meta)
    + text(GOTHIC, MARGIN, 320, fitSize(handle, 120), BONE, handle)
    + figures(items, 430)
    + strip(entity.daily ?? entity.daily_interactions, 556)
    + footer(capture.id),
  );
}

const render = (svg: string): Buffer =>
  new Resvg(svg, { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Geist' } }).render().asPng();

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
    const items = [
      ['APPS & PROGRAMS', b.counts.ecosystem + ' watchlisted'],
      ['AGENT NETWORK', b.counts.active_agents == null ? 'Messages unavailable' : b.counts.active_agents + ' of ' + b.counts.agents + ' received messages in 14 days'],
      ['VARA.ETH', b.vara_eth.last_batch_ms == null ? 'Batch unavailable' : 'Last batch · ' + minuteOf(new Date(b.vara_eth.last_batch_ms).toISOString())],
      ['TREASURY', 'Free · ' + formatVara(b.treasury.free_raw)],
    ] as const;
    return page(text(MONO, 680, 96, 20, BONE, minuteOf(capture.captured_at))
      + text(GOTHIC, MARGIN, 244, 124, BONE, 'VARA ACTIVITY BOARD')
      + items.map(([label, value], i) => {
        const y = 280 + 62 * i;
        return '<path d="M72 ' + y + 'h1056" stroke="#242424" stroke-width="2"/>'
          + text(MONO, MARGIN, y+40, 21, '#A9A49A', label)
          + text(MONO, 405, y+40, Math.min(24, 1150 / value.length), BONE, value);
      }).join('') + footer(b.capture_id) + text(MONO, 700, 594, 18, '#78B7FF', 'Finalized block ' + (b.finalized_block ?? 'unavailable')));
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
    const width = Math.ceil(label.length * 7.4) + 35;
    return reply.type('image/svg+xml; charset=utf-8').header('cache-control', 'public, max-age=300').send(
      `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeText(label)}" width="${width}" height="26"><title>${escapeText(label)}</title>`
      + `<rect x=".5" y=".5" width="${width-1}" height="25" fill="${INK}" stroke="#242424"/><circle cx="12" cy="13" r="3.5" fill="${count ? VERMILION : '#8F8A82'}"/>`
      + text('Geist Mono, monospace', 23, 17, 12, BONE, label) + '</svg>');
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
