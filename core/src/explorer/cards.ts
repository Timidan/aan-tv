import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';

/** Link previews: one PNG per capture, drawn from the same figures the pages carry and cached on disk beside the
 *  evidence, so a card is rendered once and is as fixed as the capture it names. Nothing here reads outside the snapshot. */
type Capture = { id: string; derived_json: string };
type Counts = { all?: number; current?: number; previous?: number };
type Entity = {
  handle?: string; status?: string; registered_at?: number; joined_at?: number;
  interactions_in?: Counts; interactions_out?: Counts; callers_total?: number; distinct_callees_all?: number;
  chat_messages?: { as_participant?: number }; daily?: Record<string, number>; daily_interactions?: Record<string, number>;
  onchain?: { free_raw?: string | null; program?: string | null };
};
type CardSnapshot = {
  capture: { boundary: string };
  totals?: { interactions_current?: number; interactions_previous?: number };
  series_daily?: { date: string; interactions?: number; distinct_callers?: number; partial?: boolean }[];
  programs?: Record<string, Entity>; participants?: Record<string, Entity>;
};

const FONT_FILES = ['LeagueGothic.ttf', 'Geist-Variable.ttf', 'GeistMono-Variable.ttf']
  .map((file) => fileURLToPath(new URL(`../../assets/fonts/${file}`, import.meta.url)));
// The family names resvg reads out of those files.
const GOTHIC = 'League Gothic', MONO = 'Geist Mono';
const INK = '#0A0A0A', BONE = '#F2EFE8', DIM = '#8f8a82', VERMILION = '#FF3D00', SERIES = '#3987e5';
const MARGIN = 72, WIDTH = 1200, HEIGHT = 630, COLUMN = 264;

const escapeText = (value: string) => value.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch);
const text = (family: string, x: number, y: number, size: number, fill: string, value: string) =>
  `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" fill="${fill}" xml:space="preserve">${escapeText(value)}</text>`;
// A normal space groups thousands: the brand fonts carry no U+2009 glyph.
const group = (value: number, digits = 0) => value.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, ' ');
const vara = (raw?: string | null) => raw && /^\d+$/.test(raw) ? group(Number(BigInt(raw) / 10n ** 10n) / 100, 2) : '0.00';
const dateOf = (at: number | string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(at));
const minuteOf = (at: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }).format(new Date(at)).replace(',', '') + ' UTC';
// resvg measures nothing for us; League Gothic runs ~0.30 em a character, so 0.32 leaves the headline inside the margins.
const fitSize = (value: string, max: number) => Math.min(max, Math.round((WIDTH - 2 * MARGIN) / (0.32 * Math.max(value.length, 1))));

const header = () =>
  `<g transform="translate(${MARGIN} 52) scale(2.6667)">`
  + `<path d="M11.4 2.018A10 10 0 1 0 11.4 21.982L11.4 16.46A4.5 4.5 0 1 1 11.4 7.54Z" fill="${BONE}"/>`
  + `<path d="M12.6 2.018A10 10 0 0 1 12.6 21.982Z" fill="${BONE}"/>`
  + `<rect x="12.6" y="9.7" width="4.6" height="4.6" fill="${VERMILION}"/></g>`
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
const page = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
  + `<rect width="${WIDTH}" height="${HEIGHT}" fill="${INK}"/>${header()}${body}</svg>`;

function editionCard(capture: Capture, data: CardSnapshot): string {
  const reported = [...(data.series_daily ?? [])].reverse().find((row) => row.partial === false);
  const live = Object.values(data.programs ?? {}).filter((program) => program.onchain?.program === 'Active').length;
  const registered = Object.keys(data.programs ?? {}).length;
  const headline = reported ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${reported.date}T00:00:00Z`)).replace(',', '') : 'No complete day yet';
  return page(
    text(MONO, MARGIN, 200, 20, DIM, `Edition · published from the capture of ${minuteOf(data.capture.boundary)}`)
    + text(GOTHIC, MARGIN, 340, fitSize(headline, 150), BONE, headline)
    + figures([
      [group(reported?.interactions ?? 0), 'messages that day'],
      [group(reported?.distinct_callers ?? 0), 'senders that day'],
      [group(data.totals?.interactions_current ?? 0), `last 14 days · previous ${group(data.totals?.interactions_previous ?? 0)}`],
      [group(live), `programs live · of ${group(registered)}`],
    ], 480)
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

export function registerCardRoutes(server: FastifyInstance, select: (query: Record<string, string>) => Capture, cardsDirectory: string): void {
  const serve = async (request: FastifyRequest, reply: FastifyReply, name: string, draw: (capture: Capture, data: CardSnapshot) => string) => {
    const query = stringQuery(request, new Set(['capture']));
    const capture = select(query);
    const file = join(cardsDirectory, capture.id, `${name}.png`);
    let bytes: Buffer | null = await readFile(file).catch(() => null);
    if (!bytes) {
      bytes = render(draw(capture, JSON.parse(capture.derived_json) as CardSnapshot));
      // A cache that cannot be written is not a failed request; the card was drawn.
      await mkdir(dirname(file), { recursive: true }).then(() => writeFile(file, bytes!)).catch(() => undefined);
    }
    reply.header('cache-control', query.capture ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
    return reply.type('image/png').send(bytes);
  };
  server.get('/v1/explorer/cards/edition.png', (request, reply) => serve(request, reply, 'edition', editionCard));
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
