import { mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

import Database from 'better-sqlite3';

import type { BlockRows, EndRow } from './decode.js';
import { LIVE_SCHEMA, LIVE_VERSION } from './schema.js';
import type { Entry, Hex, Outcome } from './types.js';

const BLOCKS_A_DAY = 28_800;

export interface Range { from_block: number; to_block: number }

const TABLES = [...LIVE_SCHEMA.matchAll(/^CREATE TABLE (\w+)/gm)].map(([, name]) => name!).sort().join();

const sizeOf = (path: string) => statSync(path, { throwIfNoEntry: false })?.size ?? 0;

/** Stops at a file that is damaged. It looks through a connection that cannot write: closing one that can would change the file. */
function lookOver(path: string): void {
  if (!sizeOf(path)) {
    if (sizeOf(path + '-wal')) throw new Error(`${path} is empty but its -wal file is not, so both were left as they are: put the file back, or build a new one elsewhere.`);
    return;
  }
  let said: unknown, db: Database.Database | undefined;
  try {
    db = new Database(path, { readonly: true, timeout: 1_000 });
    said = db.pragma('quick_check(1)', { simple: true });
  } catch (error) {
    if (!/^SQLITE_(NOTADB|CORRUPT)/.test((error as { code?: string }).code ?? '')) throw error;
    said = (error as Error).message;
  } finally {
    db?.close();
  }
  if (said !== 'ok') throw new Error(`${path} cannot be used (${String(said).replace(/\s+/g, ' ').slice(0, 160)}), so it was left as it is: build a new file beside it.`);
}

/** Opens the index for writing. Tables are only made in a file that holds none: any other file than an index of this version is refused as it is. */
export function openLiveStore(path: string): Database.Database {
  mkdirSync(dirname(path), { recursive: true });
  lookOver(path);
  const db = new Database(path, { timeout: 1_000 }); // a wait for a lock holds up every request
  try {
    db.transaction(() => {
      const version = db.pragma('user_version', { simple: true }) as number;
      const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all() as string[]).join();
      if (version === LIVE_VERSION && tables === TABLES) return;
      if (version || tables) throw new Error(`${path} is not a live index of version ${LIVE_VERSION} (it says version ${version}), so it was left as it is: build a new file beside it.`);
      db.exec(LIVE_SCHEMA);
      db.pragma('user_version = ' + LIVE_VERSION);
    }).immediate();
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

export function openLiveReader(path: string): Database.Database {
  return new Database(path, { readonly: true, fileMustExist: true });
}

export function nextRev(db: Database.Database): number {
  return db.prepare('UPDATE counter SET rev = rev + 1 RETURNING rev').pluck().get() as number;
}

/** Adds a stretch of read blocks, joined to any range it touches. */
export function markRead(db: Database.Database, from: number, to: number): void {
  const touched = db.prepare('DELETE FROM ranges WHERE from_block <= ? AND to_block >= ? RETURNING *').all(to + 1, from - 1) as Range[];
  db.prepare('INSERT INTO ranges VALUES (?, ?)').run(Math.min(from, ...touched.map((range) => range.from_block)), Math.max(to, ...touched.map((range) => range.to_block)));
}

/** `block` and `read_at`: when it was last read, or looked at again and found unchanged. After a failure they stay those of the last look that worked. */
export interface Fact<T> { value: T | null; block: number | null; read_at: number; ok: boolean; error: string | null }

/** Records one reading of chain state. A failed one (`error`) keeps the last good value and its block. */
export function putFact(db: Database.Database, key: string, reading: { value: unknown; block: number | null } | { error: string }): void {
  if ('error' in reading) {
    db.prepare('INSERT INTO facts (key, read_at, ok, error) VALUES (?, ?, 0, ?) ON CONFLICT(key) DO UPDATE SET ok = 0, error = excluded.error').run(key, Date.now(), reading.error);
  } else {
    db.prepare('INSERT OR REPLACE INTO facts VALUES (?, ?, ?, 1, NULL, ?)').run(key, reading.block, Date.now(), JSON.stringify(reading.value));
  }
}

export function getFact<T>(db: Database.Database, key: string): Fact<T> | null {
  const row = db.prepare('SELECT * FROM facts WHERE key = ?').get(key) as { json: string | null; block: number | null; read_at: number; ok: number; error: string | null } | undefined;
  if (!row) return null;
  return { value: row.json === null ? null : JSON.parse(row.json) as T, block: row.block, read_at: row.read_at, ok: row.ok === 1, error: row.error };
}

const answers = new WeakMap<Database.Database, Map<string, { version: unknown; answer: unknown }>>();

/** Works something out once for as long as `version` stays the same: by default, as long as nothing in the file changes. For a reading connection: it does not see its own writes as changes. */
export function kept<T>(db: Database.Database, question: string, answer: () => T, version: unknown = db.pragma('data_version', { simple: true })): T {
  let known = answers.get(db);
  if (!known) answers.set(db, known = new Map());
  let held = known.get(question);
  if (held?.version !== version) {
    known.delete(question);
    if (known.size >= 100) known.delete(known.keys().next().value!);
    known.set(question, held = { version, answer: answer() });
  }
  return held!.answer as T;
}

/** Changes whenever one of these readings is made again, or fails. */
export const madeAt = (db: Database.Database, keys: string[]) => (db.prepare(`SELECT key, block, read_at, ok, error FROM facts WHERE key IN (${keys.map(() => '?').join()}) ORDER BY key`).raw().all(keys) as unknown[][]).join();

/** A reading, taken apart once for as long as it stands. */
export const factOf = <T>(db: Database.Database, key: string) => kept(db, 'fact ' + key, () => getFact<T>(db, key), madeAt(db, [key]));

interface Moment { block: number; ts: number }

function headAt(db: Database.Database): Moment | null {
  const head = getFact<{ ts: number }>(db, 'head');
  return head?.value ? { block: head.block!, ts: head.value.ts } : null;
}

/** How long one block took over the last day. The chain aims at 3 seconds and misses some, which adds up over a week. */
export function blockMs(db: Database.Database): number {
  const head = headAt(db);
  const past = head && db.prepare('SELECT block, ts FROM blocks WHERE block >= ? AND block < ? ORDER BY block LIMIT 1').get(head.block - BLOCKS_A_DAY, head.block) as Moment | undefined;
  return past ? (head.ts - past.ts) / (head.block - past.block) : 3_000;
}

/** When a block was made or, past the head, is due. Blocks that hold nothing are not kept, so their time is placed between the nearest known ones. */
export function timeAt(db: Database.Database, block: number): number | null {
  const below = db.prepare('SELECT block, ts FROM blocks WHERE block <= ? ORDER BY block DESC LIMIT 1').get(block) as Moment | undefined;
  const above = db.prepare('SELECT block, ts FROM blocks WHERE block >= ? ORDER BY block LIMIT 1').get(block) as Moment | undefined;
  const points = [below, above, headAt(db)].filter((point) => !!point).sort((a, b) => a.block - b.block);
  const last = points.findLast((point) => point.block <= block), next = points.find((point) => point.block >= block);
  const near = last ?? next;
  if (!near) return null;
  const pace = last && next && last.block < next.block ? (next.ts - last.ts) / (next.block - last.block) : blockMs(db);
  return Math.round(near.ts + (block - near.block) * pace);
}

/** The first block made after a moment, looking back `length` milliseconds from `to`. No day holds more than 28 800 blocks; most hold fewer. */
export function back(db: Database.Database, to: number, length: number): number {
  let low = Math.max(0, to - Math.ceil(length / 86_400_000 * BLOCKS_A_DAY) + 1), high = to;
  const since = (timeAt(db, to) ?? 0) - length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if ((timeAt(db, middle) ?? 0) <= since) low = middle + 1;
    else high = middle;
  }
  return low;
}
/** The first block of the last `days` days up to `to`, by the clock. */
export const daysBack = (db: Database.Database, to: number, days: number): number => back(db, to, days * 86_400_000);

/** Commits a run of blocks: what they held, and that they were read. The `failed` ones stay unread. */
export function saveRun(db: Database.Database, from: number, to: number, blocks: BlockRows[], failed: number[] = []): void {
  db.transaction(() => {
    for (const block of blocks) saveBlock(db, block);
    let start = from;
    for (const hole of [...failed.sort((a, b) => a - b), to + 1]) {
      if (hole > start) markRead(db, start, hole - 1);
      start = hole + 1;
    }
  })();
}

function saveBlock(db: Database.Database, { n, hash, ts, hidden, messages, steps, ends, activity, programs }: BlockRows): void {
  if (hidden || messages.length || steps.length || ends.length || activity.length) db.prepare('INSERT INTO blocks VALUES (?, ?, ?, ?)').run(n, hash, ts, hidden);
  for (const { id, code_id, status } of programs) {
    const named = db.prepare('SELECT code_id FROM programs WHERE id = ?').pluck().get(id);
    db.prepare(`INSERT INTO programs (id, code_id, status, status_block, created_block) VALUES (@id, @code_id, @status, @n, @created) ON CONFLICT(id) DO UPDATE SET
      code_id = coalesce(code_id, excluded.code_id), created_block = coalesce(excluded.created_block, created_block),
      status = iif(excluded.status_block >= status_block, excluded.status, status), status_block = max(excluded.status_block, status_block)`).run({ id, code_id, status, n, created: status === 'active' ? n : null });
    if (code_id && !named) nameMessages(db, id); // later blocks can be in the index already
  }
  for (const message of messages) {
    const { interface: iface, entry_id, entry, sender, recipient } = message;
    db.prepare(`INSERT INTO messages (id, rev, block, idx, ts, sender, recipient, entry, parent, method, interface, entry_id, payload, payload_size, value, gas_limit, voucher, extrinsic, outcome)
      VALUES (@id, @rev, @block, @idx, @ts, @sender, @recipient, @entry, @parent, @method, @interface, @entry_id, @payload, @payload_size, @value, @gas_limit, @voucher, @extrinsic, @outcome)`)
      .run({ ...message, block: n, ts, rev: nextRev(db), outcome: ran(entry) ? 'queued' : 'sent', method: iface ? nameOf(db, { interface: iface, entry_id, entry, sender, recipient }) : message.method });
  }
  const step = db.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)');
  for (const { message, idx, kind, detail } of steps) step.run(message, n, idx, kind, detail);
  for (const end of ends) step.run(end.message, n, end.idx, end.reply ? 'replied' : 'status', JSON.stringify(end));
  for (const { idx, kind, title, who, other, value, href, data } of activity) {
    db.prepare('INSERT INTO activity VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(n, idx, nextRev(db), ts, kind, title, who, other, value, href, data && JSON.stringify(data));
  }
  for (const id of new Set([...messages.map((message) => message.id), ...steps.map((row) => row.message), ...ends.map((end) => end.message)])) settle(db, id);
}

const ran = (entry: Entry) => entry !== 'sent' && entry !== 'event';

/** Blocks are read in any order, so the end of a message can be known before the message is: it waits in `steps`. */
function settle(db: Database.Database, id: Hex): void {
  const message = db.prepare('SELECT entry, outcome, waits, end_block FROM messages WHERE id = ?').get(id) as { entry: Entry; outcome: Outcome; waits: number; end_block: number | null } | undefined;
  if (!message || !ran(message.entry)) return;
  const steps = db.prepare('SELECT block, kind, detail FROM steps WHERE message = ? ORDER BY block, idx').all(id) as { block: number; kind: string; detail: string | null }[];
  const waits = steps.filter((step) => step.kind === 'waited').length;
  const end = steps.find((step) => step.kind === (message.entry === 'reply' ? 'status' : 'replied'));
  if (end) {
    const { outcome, reason, reply } = JSON.parse(end.detail!) as EndRow;
    db.prepare(`UPDATE messages SET rev = ?, waits = ?, outcome = ?, reason = ?, end_block = ?, reply_id = ?, reply_code = ?, reply_payload = ?, reply_size = ?, reply_value = ? WHERE id = ?`)
      .run(nextRev(db), waits, outcome, reason, end.block, reply?.id ?? null, reply?.code ?? null, reply?.payload ? Buffer.from(reply.payload.slice(2), 'hex') : null, reply?.size ?? null, reply?.value ?? null, id);
  } else {
    const paused = steps.findLast((step) => step.kind === 'waited' || step.kind === 'woken')?.kind === 'waited';
    const outcome = message.end_block !== null ? message.outcome : paused ? 'waiting' : 'queued';
    if (waits !== message.waits || outcome !== message.outcome) db.prepare('UPDATE messages SET rev = ?, waits = ?, outcome = ? WHERE id = ?').run(nextRev(db), waits, outcome, id);
  }
  db.prepare("DELETE FROM steps WHERE message = ? AND kind IN ('replied', 'status')").run(id);
}

interface Named { interface: Hex; entry_id: number | null; entry: Entry; sender: Hex; recipient: Hex }

/** A Sails header names a call by the interface and the position in it. The program's own code says what that is. Without it
 *  another code does, but only while every one that publishes the interface says the same: anybody can publish any text. */
function nameOf(db: Database.Database, { interface: iface, entry_id, entry, sender, recipient }: Named): string | null {
  const [list, program] = ran(entry) ? ['functions', recipient] : ['events', sender];
  const said = db.prepare(`SELECT service || '.' || (${list} ->> CAST(? AS INTEGER)) AS name, code_id = (SELECT code_id FROM programs WHERE id = ?) AS own FROM interfaces WHERE id = ?`)
    .all(entry_id, program, iface) as { name: string | null; own: number | null }[];
  const names = new Set((said.some(({ own }) => own) ? said.filter(({ own }) => own) : said).map(({ name }) => name));
  return names.size === 1 ? [...names][0]! : null;
}

/** The services an interface text publishes under an id. Only the second version of the format has ids. */
export function servicesOf(idl: string): { id: Hex; service: string; functions: string[]; events: string[] }[] {
  return idl.replaceAll('\r', '').split(/^(?=service )/m).flatMap((text) => {
    const [, service, id] = /^service (\w{1,80})@(0x[0-9a-f]{16}) \{\n/.exec(text) ?? [];
    if (!service || !id) return [];
    const names = (section: string) => {
      const start = text.indexOf(`\n    ${section} {\n`), placed: string[] = [];
      if (start < 0) return placed;
      [...text.slice(start, text.indexOf('\n    }', start + 1)).matchAll(/^ {8}(?:@entry_id: (\d{1,3})\s+)?([A-Za-z_]\w{0,79})/gm)]
        .sort((a, b) => a[2]!.toLowerCase() < b[2]!.toLowerCase() ? -1 : 1)
        .forEach(([, entry, name], position) => { placed[Number(entry ?? position)] = name!; });
      return placed;
    };
    return [{ id, service, functions: names('functions'), events: names('events') }];
  });
}

export function saveCode(db: Database.Database, id: Hex, idl: string | null): void {
  db.prepare('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, ?)').run(id, idl, idl && (/^program (\w{1,80}) \{/m.exec(idl)?.[1] ?? null), Date.now());
  for (const { id: iface, service, functions, events } of idl ? servicesOf(idl) : []) {
    db.prepare('INSERT OR REPLACE INTO interfaces VALUES (?, ?, ?, ?, ?)').run(iface, id, service, JSON.stringify(functions), JSON.stringify(events));
  }
}

/** Names every call again, or those of one program, for when more became known about who publishes what. */
export function nameMessages(db: Database.Database, only?: Hex): void {
  const program = "iif(entry IN ('sent', 'event'), sender, recipient)";
  const calls = db.prepare(`SELECT DISTINCT interface, entry_id, entry, ${program} AS program, method FROM messages WHERE interface IS NOT NULL ${only ? `AND (sender = @only OR recipient = @only) AND ${program} = @only` : ''}`).all({ only }) as (Named & { program: Hex; method: string | null })[];
  for (const call of calls) {
    const method = nameOf(db, { ...call, sender: call.program, recipient: call.program });
    if (method === call.method) continue;
    const ids = db.prepare(`SELECT id FROM messages WHERE interface = @interface AND entry_id = @entry_id AND entry = @entry AND ${program} = @program AND method IS @method`).pluck().all(call) as Hex[];
    for (const id of ids) db.prepare('UPDATE messages SET rev = ?, method = ? WHERE id = ?').run(nextRev(db), method, id);
  }
}
