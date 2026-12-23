import type Database from 'better-sqlite3';

import { nameMessages, putFact } from '../store.js';
import type { Hex } from '../types.js';
import { firstBlocks, type Head } from './rpc.js';

const CHUNK = 250;

/** Every program on Vara as the chain holds it now. The block each was created in is looked up once, on the archive node. */
export async function readPrograms(head: Head, db: Database.Database): Promise<{ programs: number }> {
  const storage = head.item('gearProgram.programStorage');
  const programs = (await storage.entries()).map(([{ args }, stored]) => {
    const { type, inner } = stored.unwrap(), active = type === 'Active';
    return { id: args[0]!.toHex(), status: type.toLowerCase(), code_id: active ? inner.get('codeId').toHex() : null, inheritor: active ? null : inner.toHex() };
  });
  const save = db.prepare(`INSERT INTO programs (id, code_id, status, status_block, inheritor) VALUES (@id, @code_id, @status, @block, @inheritor)
    ON CONFLICT(id) DO UPDATE SET code_id = coalesce(excluded.code_id, code_id), inheritor = coalesce(excluded.inheritor, inheritor),
      status = iif(excluded.status_block >= status_block, excluded.status, status), status_block = max(excluded.status_block, status_block)`);
  db.transaction(() => { for (const program of programs) save.run({ ...program, block: head.block }); nameMessages(db); })();
  putFact(db, 'programs', { block: head.block, value: { programs: programs.length } }); // the list is whole; finding when each was created can take many minutes the first time

  const place = db.prepare('UPDATE programs SET created_block = ? WHERE id = ?'), missing = db.prepare('SELECT id FROM programs WHERE created_block IS NULL').pluck().all() as Hex[];
  for (let at = 0; at < missing.length; at += CHUNK) {
    const ids = missing.slice(at, at + CHUNK);
    const blocks = await firstBlocks(ids.map((id) => ({ key: storage.key(id), before: 0, by: head.block, holds: (raw) => raw !== null })));
    db.transaction(() => { ids.forEach((id, index) => place.run(blocks[index], id)); })();
  }
  return { programs: programs.length };
}
