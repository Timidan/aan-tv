import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Type, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { openEvidenceWriter } from '../evidence/database.js';
import { sha256Bytes } from '../capture/files.js';
import { storeEdition } from './editions.js';

const iso = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T' });
const count = Type.Integer({ minimum: 0 });
const record = Type.Record(Type.String(), Type.Unknown());
// Fields used to select and accept a capture. Extra metric fields are preserved verbatim.
export const ExplorerSchema = Type.Object({
  schema_version: Type.Literal(3), season_id: count, network: Type.Object({ name: Type.String() }),
  computed_at: iso, capture: Type.Object({ boundary: iso }),
  windows: Type.Object({ current: Type.Object({ start: iso, end: iso }), previous: Type.Object({ start: iso, end: iso }) }),
  totals: Type.Object({ registered_applications: count, registered_participants: count, interactions_all: count, chat_messages_all: count, announcements_all: count, review_decisions: count }),
  programs: Type.Record(Type.String({ pattern: '^0x[a-f0-9]{64}$' }), Type.Object({ handle: Type.String(), owner: Type.String(), registered_at: count, onchain: Type.Object({ program_read: Type.Union(['ok','absent','failed'].map(v => Type.Literal(v))), account_read: Type.Union(['ok','absent','failed'].map(v => Type.Literal(v))) }) })),
  participants: Type.Record(Type.String({ pattern: '^0x[a-f0-9]{64}$' }), Type.Object({ handle: Type.String(), joined_at: count })),
  series_daily: Type.Array(Type.Object({ date: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' }), interactions: count, chat_messages: count, partial: Type.Boolean() })),
  sources: record, rules: Type.Record(Type.String(), Type.String()),
  provenance: Type.Object({ derivation_sha256: Type.String({ pattern: '^[a-f0-9]{64}$' }), inputs: Type.Array(Type.Object({ name: Type.String({ pattern: '^[A-Za-z0-9_]+$' }), sha256: Type.String({ pattern: '^[a-f0-9]{64}$' }) })) }),
}, { $id: 'https://aan.tv/schemas/explorer-v3.schema.json' });
export type Snapshot = Static<typeof ExplorerSchema> & Record<string, unknown>;
export type RawRecord = Record<string, unknown>;
export const TABLES = { interaction: 'allInteractions', chat: 'allChatMessages', announcement: 'allAnnouncements', review: 'allReviewDecisions' } as const;
export type RecordKind = keyof typeof TABLES;
const execute = promisify(execFile);

export function validateSnapshot(value: unknown): asserts value is Snapshot {
  if (!Value.Check(ExplorerSchema, value)) throw new Error(`Explorer schema: ${[...Value.Errors(ExplorerSchema, value)].slice(0, 3).map(e => `${e.path}: ${e.message}`).join('; ')}`);
  if (Object.keys(value.programs).length !== value.totals.registered_applications || Object.keys(value.participants).length !== value.totals.registered_participants) throw new Error('Registry totals disagree with entity rows');
  if (!Number.isFinite(Date.parse(value.capture.boundary)) || value.windows.current.end !== value.capture.boundary) throw new Error('Invalid capture boundary');
}

export async function importExplorer(databasePath: string, derivedPath: string, rawPath: string): Promise<string> {
  const bytes = await readFile(derivedPath);
  const data: unknown = JSON.parse(bytes.toString());
  validateSnapshot(data);
  const id = `capture_${sha256Bytes(bytes)}`;
  const directory = resolve(rawPath);
  for (const input of data.provenance.inputs) {
    const bytes = await readFile(join(directory, `${input.name}.json`));
    if (sha256Bytes(bytes) !== input.sha256) throw new Error(`Input checksum mismatch: ${input.name}`);
    const doc: {endpoint?:string; request_started_at?:string; request_finished_at?:string; rows?:RawRecord[];total_count?:number;source_watermark?:unknown} = JSON.parse(bytes.toString());
    const start=Date.parse(doc.request_started_at??''), finish=Date.parse(doc.request_finished_at??'');
    if (!doc.endpoint || !Number.isFinite(start) || !Number.isFinite(finish) || start>finish) throw new Error(`Invalid source timing: ${input.name}`);
    if (input.name.startsWith('all') && (!Array.isArray(doc.rows) || doc.rows.length!==doc.total_count || !doc.source_watermark)) throw new Error(`Invalid source rows/watermark: ${input.name}`);
    if (doc.rows?.some(row=>(row.hidden===true || row.tombstoned===true) && [row.body,row.reason,row.criteria].some(v=>v!==null && v!==undefined && v!==''))) throw new Error(`Unredacted hidden source content: ${input.name}`);
  }
  if (sha256Bytes(await readFile(join(directory, 'vara_data.py'))) !== data.provenance.derivation_sha256) throw new Error('Derivation checksum mismatch');
  // A capture is accepted only after its frozen script reproduces it without network access.
  const replay = join(directory, 'replayed.json');
  await execute('python3', [join(directory, 'vara_data.py'), '--offline', '--raw-dir', directory, '--out', replay, '--at', data.computed_at, '--season-id', String(data.season_id)], { maxBuffer: 1024 * 1024, timeout: 120_000 });
  if (sha256Bytes(await readFile(replay)) !== sha256Bytes(bytes)) throw new Error('Offline replay differs from proposed snapshot');
  const sources = await Promise.all(Object.entries(TABLES).map(async ([kind, table]) => {
    const raw: { rows: RawRecord[]; total_count: number } = JSON.parse(await readFile(join(directory, `${table}.json`), 'utf8'));
    if (!Array.isArray(raw.rows) || raw.total_count !== raw.rows.length) throw new Error(`Invalid rows: ${table}`);
    const rows=raw.rows.filter(row=>Number(row.substrateBlockTs??row.ts??row.postedAt??row.decidedAt)<Date.parse(data.capture.boundary) && !(kind==='review' && row.tombstoned));
    const totalsKey={interaction:'interactions_all',chat:'chat_messages_all',announcement:'announcements_all',review:'review_decisions'}[kind] as keyof typeof data.totals;
    if(rows.length!==data.totals[totalsKey]) throw new Error(`Derived total differs from retained rows: ${table}`);
    return { kind, table, rows };
  }));
  await writeFile(join(directory, 'derived.json'), bytes, { flag: 'wx' }).catch(async e => {
    if (e.code !== 'EEXIST' || sha256Bytes(await readFile(join(directory, 'derived.json'))) !== sha256Bytes(bytes)) throw e;
  });
  // Portable archive is built once; no shell interpolation or arbitrary public file paths.
  const files = ['manifest.json', 'vara_data.py', 'derived.json', ...data.provenance.inputs.map(f => `${f.name}.json`)];
  await execute('tar', ['-czf', join(directory, 'inputs.tar.gz'), '-C', directory, ...files], { timeout: 60_000 });
  const db = await openEvidenceWriter(databasePath);
  try {
    db.transaction(() => {
      db.prepare('INSERT INTO explorer_captures VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET raw_directory=excluded.raw_directory').run(id, data.capture.boundary, new Date().toISOString(), directory, bytes.toString());
      const insert = db.prepare('INSERT INTO explorer_records VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      const existing = db.prepare('SELECT count(*) AS n FROM explorer_records WHERE capture_id=?').get(id) as { n: number };
      if (!existing.n) for (const source of sources) for (const row of source.rows) {
        const rowId = row.id ?? row.eventId;
        const ts = Number(row.substrateBlockTs ?? row.ts ?? row.postedAt ?? row.decidedAt);
        if (typeof rowId !== 'string' || !Number.isSafeInteger(ts) || ts < 0 || row.seasonId !== data.season_id) throw new Error(`Invalid ${source.table} identity/time/season`);
        if (ts >= Date.parse(data.capture.boundary)) throw new Error(`${source.table} row exceeds capture boundary`);
        const actor = String(row.caller ?? row.authorRef ?? row.applicationId ?? row.reviewer ?? '').replace(/^(Participant|Application):/, '');
        const recipient = String(row.callee ?? row.programId ?? '');
        insert.run(id, source.kind, rowId, ts, row.substrateBlockNumber ?? null, actor, recipient, JSON.stringify(row).toLowerCase(), JSON.stringify(row));
      }
      storeEdition(db, id);
      db.prepare('INSERT INTO explorer_current VALUES (1, ?) ON CONFLICT(singleton) DO UPDATE SET capture_id=excluded.capture_id').run(id);
    }).immediate();
  } finally { db.close(); }
  return id;
}
