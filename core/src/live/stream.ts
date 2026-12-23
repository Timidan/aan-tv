import { isIP, SocketAddress } from 'node:net';
import { PassThrough } from 'node:stream';

import type Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';

import { ApiProblem } from '../api/errors.js';
import { stringQuery } from '../api/routes/shared.js';
import { ACTIVITY, MESSAGE, whole } from './messages-routes.js';
import { getFact, kept, madeAt } from './store.js';
import { turns } from './turns.js';
import type { Turns, Validators } from './types.js';

const CLIENTS = 500;
const CLIENTS_PER_ADDRESS = 10;
const REPLAY = 300; // rows sent again after a break; past that the client reloads
const RECENT = 1_200; // blocks, an hour: rows from further back are history being filled in
const BUFFER = 262_144; // bytes a slow client may fall behind
const HEARTBEAT = 20; // ticks

const line = (event: string, data: unknown, rev: number) => `id: ${rev}\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

/** Who a stream counts against, without the port some proxies add. Whoever has one IPv6 address has the 2^64 around it. */
export function networkOf(name: string): string {
  const ip = name.replace(/^\[(.+)\](?::\d+)?$/, '$1').replace(/^([\d.]+):\d+$/, '$1');
  if (isIP(ip) !== 6) return ip;
  const { address } = new SocketAddress({ address: ip.replace(/%.*/, ''), family: 'ipv6' }); // one address can be written in many ways
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head, tail] = address.split('::').map((part) => part ? part.split(':') : []) as [string[], string[]?];
  return (tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head).slice(0, 4).join(':');
}

export function registerStream(server: FastifyInstance, db: Database.Database): void {
  const clients = new Map<PassThrough, string>();
  const current = () => ({ rev: db.prepare('SELECT rev FROM counter').pluck().get() as number, head: getFact<{ ts: number }>(db, 'head') });
  /** Carries the newest rev, so a client that saw no message yet still resumes from the right place. */
  const headLine = ({ rev, head }: ReturnType<typeof current>) => head?.value ? line('head', { block: head.block, ts: head.value.ts }, rev) : '';
  const names = () => kept(db, 'names of validators', () => new Map(getFact<Validators>(db, 'validators')?.value?.items.map(({ id, name }) => [id, name] as const)), madeAt(db, ['validators']));
  /** The blocks after one of them. `all` adds the validators and what they made up to the last of these blocks. */
  const turnsLine = (after: number, rev: number, all: boolean): string => {
    const blocks = turns.blocks.filter(({ block }) => block > after);
    if (!blocks.length || turns.era === null) return '';
    return line('turns', { blocks, ...all && { era: turns.era, makers: turns.validators.map((id) => ({ id, name: names().get(id) ?? null, made: turns.made.get(id) ?? 0 })) } } satisfies Turns, rev);
  };
  /** Everything inserted or changed after one rev up to another, or null when it is more than a break should replay. */
  const changes = (after: number, until: number, recent: number): string | null => {
    const bound = { after, until, recent, limit: REPLAY + 1 };
    const rows = [
      ...db.prepare(`SELECT 'message' AS event, ${MESSAGE} FROM messages WHERE rev > @after AND rev <= @until AND entry <> 'event' AND (coalesce(end_block, block) > @recent OR outcome IN ('queued', 'waiting')) ORDER BY rev LIMIT @limit`).all(bound),
      ...db.prepare(`SELECT 'activity' AS event, ${ACTIVITY} FROM activity WHERE rev > @after AND rev <= @until AND block > @recent ORDER BY rev LIMIT @limit`).all(bound),
    ] as { event: string; rev: number }[];
    if (rows.length > REPLAY) return null;
    const text = rows.sort((a, b) => a.rev - b.rev).map(({ event, ...row }) => line(event, row, row.rev)).join('');
    return Buffer.byteLength(text) > BUFFER ? null : text;
  };

  let last = current(), ticks = 0, told = turns.blocks.at(-1)?.block ?? 0, era = turns.era;
  // A fall of the counter is only seen when it lasts past a tick, which is enough: a file is never rebuilt under a running server.
  const tick = () => {
    const [now, text] = db.transaction(() => {
      const state = current();
      return [state, state.rev === last.rev ? '' : (state.rev < last.rev ? null : changes(last.rev, state.rev, (state.head?.block ?? 0) - RECENT)) ?? line('reload', {}, state.rev)] as const;
    })();
    const out = text + turnsLine(told, now.rev, era !== turns.era) + (now.head?.block === last.head?.block ? '' : headLine(now)) + (++ticks % HEARTBEAT ? '' : ': still here\n\n');
    last = now;
    told = turns.blocks.at(-1)?.block ?? told;
    era = turns.era;
    if (out) for (const client of clients.keys()) {
      client.write(out);
      if (client.readableLength + client.writableLength > BUFFER) client.destroy();
    }
  };
  let failing = false;
  const timer = setInterval(() => {
    try { tick(); failing = false; } catch (error) {
      if (!failing) process.stdout.write(JSON.stringify({ route: '/v1/live/stream', event: 'read failed', error: (error as Error).message }) + '\n');
      failing = true; // `last` did not move, so the next tick that works sends what this one could not
    }
  }, 1_000);

  server.get('/v1/live/stream', { exposeHeadRoute: false }, (request, reply) => {
    const start = whole(stringQuery(request, new Set(['after'])), 'after') ?? null, network = networkOf(request.ip);
    const resume = request.headers['last-event-id'], since = typeof resume === 'string' && /^\d{1,15}$/.test(resume) ? Number(resume) : start;
    if (clients.size >= CLIENTS || [...clients.values()].filter((other) => other === network).length >= CLIENTS_PER_ADDRESS) {
      throw new ApiProblem(429, 'too-many-requests', 'Too many streams are open. Close one or try again later.');
    }
    tick(); // a page can be ahead of the last one, and a stream never begins before the page it goes on from
    const missed = since === null ? '' : since > last.rev ? null : changes(since, last.rev, 0);
    const client = new PassThrough();
    clients.set(client, network);
    client.on('close', () => clients.delete(client));
    client.write('retry: 5000\n\n' + (missed ?? line('reload', {}, last.rev)) + turnsLine(0, last.rev, true) + headLine(last));
    process.stdout.write(JSON.stringify({ route: '/v1/live/stream', event: 'open', open: clients.size }) + '\n');
    return reply.header('cache-control', 'no-store').header('x-accel-buffering', 'no').type('text/event-stream; charset=utf-8').send(client);
  });

  server.addHook('preClose', async () => {
    clearInterval(timer);
    for (const client of clients.keys()) client.end();
  });
}
