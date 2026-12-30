#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { parseArgs, promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { importExplorer } from './store.js';
import { createReadServer } from '../api/server.js';
import { createIntakeServer } from '../disputes/server.js';
import { openEvidenceWriter } from '../evidence/database.js';
import { atomicWriteJson } from '../capture/files.js';
import { loadTrustedPublicKeys } from '../publications/index.js';
import { captureChainRange } from '../chain/capture.js';
import { writePulse } from './pulse.js';
import { readWatchlist } from './listings.js';
import { backfillEditions } from './editions.js';
import { startIngest } from '../live/ingest.js';
import { startStateReaders } from '../live/state/index.js';
import { openLiveStore } from '../live/store.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  root: { type:'string', default: '../var/explorer' }, raw: {type:'string'}, derived: {type:'string'},
  origin: {type:'string', default:'http://127.0.0.1:5174'}, 'web-root': {type:'string'}, port: {type:'string'}, 'intake-port': {type:'string',default:'3112'}, host: {type:'string',default:'127.0.0.1'}, 'trust-proxy': {type:'string'},
  'trusted-keys': {type:'string'}, 'publication-root': {type:'string'}, out:{type:'string'}, season:{type:'string',default:'1'}, 'max-blocks':{type:'string',default:'200'}, block:{type:'string'}, blocks:{type:'string'}, rpc:{type:'string'}, 'eth-rpc':{type:'string'}, days:{type:'string',default:'30'}, 'verify-db':{type:'boolean',default:false},
} });
const root = resolve(values.root);
const database = join(root,'evidence.sqlite');
await mkdir(root,{recursive:true});
const command = positionals[0];
if (command === 'import') {
  if (!values.raw || !values.derived) throw new Error('import requires --raw PATH --derived PATH');
  console.log(await importExplorer(database, values.derived, values.raw));
} else if (command === 'pulse') {
  console.log(JSON.stringify(await writePulse(root, values.rpc, values['eth-rpc'])));
} else if (command === 'refresh') {
  const raw = join(root,'raw',new Date().toISOString().replace(/[:.]/g,'-'));
  const derived = join(raw,'derived.json');
  const status = join(root,'refresh-status.json');
  try {
    await readWatchlist(join(root, 'watchlist.json'));
    await promisify(execFile)('python3',[new URL('../../../sample-ui/vara_data.py',import.meta.url).pathname,'--raw-dir',raw,'--out',derived,'--refresh','--season-id',values.season],{timeout:900_000,maxBuffer:2*1024*1024});
    const capture_id = await importExplorer(database,derived,raw);
    await atomicWriteJson(status,{state:'accepted',capture_id,finished_at:new Date().toISOString()});
    console.log(capture_id);
  } catch (error) {
    await atomicWriteJson(status,{state:'failed',finished_at:new Date().toISOString(),error:String(error).slice(0,1000)});
    throw error;
  }
} else if (command === 'index-records') {
  const db = await openEvidenceWriter(database);
  try { const sql = await readFile(new URL('../../scripts/explorer-records-index.sql', import.meta.url), 'utf8'); db.transaction(() => db.exec(sql)).immediate(); } finally { db.close(); }
  console.log('Explorer visible-record index ready');
} else if (command === 'editions') {
  const db = await openEvidenceWriter(database, 'existing');
  try { console.log(JSON.stringify({ generated: backfillEditions(db) })); } finally { db.close(); }
} else if (command === 'chain') {
  const max = Number(values['max-blocks']);
  if (!Number.isInteger(max) || max < 1 || max > 1000) throw new Error('--max-blocks must be 1..1000');
  if (values.block !== undefined && (!/^\d+$/.test(values.block) || !Number.isSafeInteger(Number(values.block)))) throw new Error('--block must be a non-negative integer');
  if (values.block !== undefined && values.blocks !== undefined) throw new Error('Use --block or --blocks, not both');
  const explicit = values.blocks ?? values.block;
  if (explicit !== undefined && (!/^\d+(,\d+)*$/.test(explicit) || explicit.split(',').some(n => !Number.isSafeInteger(Number(n))))) throw new Error('--blocks must be comma-separated non-negative integers');
  let pending: number[] = [], blocks = explicit === undefined ? [] : [...new Set(explicit.split(',').map(Number))].sort((a, b) => a - b);
  if (blocks.length > max) throw new Error('--blocks exceeds --max-blocks');
  if (explicit === undefined) {
    const db = await openEvidenceWriter(database, 'existing');
    try {
      pending = (db.prepare("SELECT DISTINCT b.block_number AS b FROM chain_events e JOIN chain_blocks b ON b.block_hash=e.block_hash JOIN chain_extrinsics x ON x.block_hash=e.block_hash AND x.extrinsic_index=json_extract(e.phase_json,'$.applyExtrinsic') WHERE e.pallet='gear' AND e.event_name='MessageQueued' AND x.call_json IS NULL AND x.decode_reason IS NULL ORDER BY b.block_number LIMIT ?").all(max) as { b: number }[]).map(row => row.b);
      const current = db.prepare('SELECT c.id, c.derived_json FROM explorer_captures c JOIN explorer_current p ON p.capture_id=c.id').get() as { id: string; derived_json: string } | undefined;
      if (!current) throw new Error('No accepted capture');
      const window = (JSON.parse(current.derived_json) as { windows: { current: { start: string; end: string } } }).windows.current;
      blocks = (db.prepare("SELECT DISTINCT r.block AS b FROM explorer_records r WHERE r.capture_id=? AND r.kind='interaction' AND r.block IS NOT NULL AND r.ts>=? AND r.ts<? AND NOT EXISTS (SELECT 1 FROM chain_blocks k WHERE k.block_number=r.block) ORDER BY r.block DESC LIMIT ?").all(current.id, Date.parse(window.start), Date.parse(window.end), max - pending.length) as { b: number }[]).map((row) => row.b).sort((a, b) => a - b);
    } finally { db.close(); }
  }
  if (!pending.length && !blocks.length) console.log('chain: no pending call decodes or missing blocks in the current window');
  for (const batch of [pending, blocks]) if (batch.length) {
    const report = await captureChainRange({ database_path: database, from_block: batch[0]!, to_block: batch.at(-1)!, blocks: batch, ...(values.rpc ? { rpc_url: values.rpc } : {}) });
    console.log(JSON.stringify({ run_id: report.run_id, requested_blocks: batch.length, indexed_ranges: report.indexed_ranges.length, gaps: report.gaps }));
  }
} else if (command === 'backup') {
  if (!values.out) throw new Error('backup requires --out PATH; retain raw/ alongside the SQLite backup');
  const db=await openEvidenceWriter(database,'existing');
  try { await db.backup(resolve(values.out)); } finally {db.close();}
  console.log('SQLite backup complete; immutable source packs remain in '+join(root,'raw'));
} else if (command === 'serve') {
  const db=await openEvidenceWriter(database,'open-or-create',{verify:false});db.close(); // full integrity scans run on backup/maintenance commands or --verify-db
  const secretPath=join(root,'intake-secret');
  try {await writeFile(secretPath,randomBytes(32),{flag:'wx',mode:0o600});} catch(e) {if ((e as NodeJS.ErrnoException).code!=='EEXIST') throw e;}
  const port=Number(values.port??'3111'), intakePort=Number(values['intake-port']);
  if (![port,intakePort].every(n=>Number.isInteger(n)&&n>0&&n<65536)) throw new Error('Invalid port');
  const server=await createReadServer({database_path:database,verify_database:Boolean(values['verify-db']),publication_root:values['publication-root']??join(root,'publications'),operational_status_path:join(root,'refresh-status.json'),corrections_path:join(root,'corrections.json'),trusted_public_key:values['trusted-keys']?await loadTrustedPublicKeys(values['trusted-keys']):[],public_base_url:values.origin,...(values['web-root']?{web_root:/^https?:\/\//.test(values['web-root'])?values['web-root']:resolve(values['web-root'])}:{}),cors_origin:values.origin});
  const intake=await createIntakeServer({spool_root:join(root,'intake'),rate_limit_secret:await readFile(secretPath),...(values['trust-proxy']?{trust_proxy:values['trust-proxy'].split(',')}:{}),cors_origin:values.origin});
  try {
    await server.listen({host:values.host,port});
    await intake.listen({host:values.host,port:intakePort});
  } catch(e) {await server.close();await intake.close();throw e;}
  console.log(`Explorer API ${port}; correction intake ${intakePort}; ${database}`);
  for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{void Promise.all([server.close(),intake.close()]).then(()=>process.exit(0));});
} else if (command === 'live') {
  const port = Number(values.port ?? '3113'), days = Number(values.days);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('--days must be 1..365');
  const path = join(root, 'live', 'live.sqlite'), log = (line: string) => { console.log('live: ' + line); };
  let db: ReturnType<typeof openLiveStore>;
  try { db = openLiveStore(path); } catch (error) { console.error((error as Error).message); process.exit(1); }
  const server = await createReadServer({ live_database_path: path, publication_root: join(root, 'publications'), operational_status_path: join(root, 'refresh-status.json'), trusted_public_key: [], public_base_url: values.origin, cors_origin: values.origin, ...(values['trust-proxy'] ? { trust_proxy: values['trust-proxy'].split(',') } : {}) });
  await server.listen({ host: values.host, port });
  console.log(`Live API ${port}; ${path}`);
  const stopIngest = startIngest(db, { rpc: values.rpc ?? 'https://archive-rpc.vara.network', days, log });
  const stopReaders = startStateReaders(db, { log });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
    stopIngest(); stopReaders();
    setTimeout(() => process.exit(0), 5_000).unref(); // a slow stream does not hold up a restart
    server.close().then(() => { db.close(); process.exit(0); }, () => process.exit(1));
  });
} else throw new Error('Usage: tsx src/explorer/main.ts import|refresh|pulse|index-records|editions|chain|serve|live|backup [--root PATH] [--web-root DIR|URL] [--host ADDR] [--trust-proxy CIDR,...] [--raw PATH --derived PATH] [--out PATH] [--rpc URL] [--eth-rpc URL] [--max-blocks N] [--block N | --blocks N,...] [--port N] [--days N]');
