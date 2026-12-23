import { escapeText } from '../explorer/cards.js';
import { grouped } from './state/rpc.js';
import type { Waiting } from './types.js';

export interface Entry { id: string; title: string; text: string; href: string; at: number | null }

/** Chain text can hold anything. Neither format allows control characters other than a line break. */
const plain = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '');
const xml = (text: string) => escapeText(plain(text));

/** What there is to know about an open row beyond its title. */
export const waitingText = ({ state, action, until_block, facts }: Waiting) => [state + (until_block === null ? '' : ` until block ${grouped(until_block)}`), facts.then, action].filter(Boolean).join('. ');

/** RSS 2.0. `base` is the origin of the site: a feed is read away from it, so every link is whole. A description is HTML inside XML, so its text is escaped twice. */
export function rss(base: string, title: string, href: string, entries: Entry[], read_at: number): string {
  const items = entries.map((entry) => `<item><title>${xml(entry.title)}</title><link>${xml(base + entry.href)}</link><guid isPermaLink="false">${xml(entry.id)}</guid>`
    + `${entry.at === null ? '' : `<pubDate>${new Date(entry.at).toUTCString()}</pubDate>`}<description>${xml(escapeText(entry.text))}</description></item>`);
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${escapeText(title)}</title><link>${escapeText(base + href)}</link><description>${escapeText(title)}, from finalized blocks, read ${new Date(read_at).toUTCString()}</description>${items.join('')}</channel></rss>`;
}

/** A calendar line holds 75 bytes. A longer one goes on after a line break and a space, never inside a character. */
function fold(line: string): string {
  let folded = '', size = 0;
  for (const character of line) {
    const bytes = Buffer.byteLength(character);
    if (size + bytes > 75) { folded += '\r\n '; size = 1; }
    folded += character;
    size += bytes;
  }
  return folded;
}

const words = (text: string) => plain(text).replace(/[\\;,]/g, '\\$&').replaceAll('\n', '\\n');
const stamp = (at: number) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');

// A calendar must hold something to be valid, also for an address with nothing open.
const UTC = ['BEGIN:VTIMEZONE', 'TZID:UTC', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0000', 'END:STANDARD', 'END:VTIMEZONE'];

/** iCalendar: one event for every row with a closing block, at the time that block is due. A referendum says what happens then; the rest expire. */
export function calendar(base: string, rows: Waiting[], read_at: number): string {
  const events = rows.filter(({ until_ts }) => until_ts !== null).flatMap((row) => [
    'BEGIN:VEVENT', `UID:${words(row.key)}@aan.tv`, `DTSTAMP:${stamp(read_at)}`, `DTSTART:${stamp(row.until_ts!)}`,
    `SUMMARY:${words(`${String(row.facts.then ?? 'Expires').split(',')[0]}: ${row.title}`)}`, `DESCRIPTION:${words(`${waitingText(row)}.\nThe time is an estimate from how fast blocks are made.`)}`, `URL:${base}${row.href}`, 'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AAN TV//Waiting on Vara//EN', 'X-WR-CALNAME:Waiting on Vara', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...UTC, ...events, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
