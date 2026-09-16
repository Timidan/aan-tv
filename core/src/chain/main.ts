#!/usr/bin/env node
import { captureChainRange } from './capture.js';

const flags = new Map<string, string>();
for (let index = 0; index < process.argv.length - 2; index += 2) {
  const key = process.argv[index + 2];
  const value = process.argv[index + 3];
  if (!key?.startsWith('--') || !value || flags.has(key)) throw new Error('Usage: --database PATH --from BLOCK --to BLOCK [--rpc URL]');
  flags.set(key, value);
}
const database_path = flags.get('--database');
const from = flags.get('--from');
const to = flags.get('--to');
if (!database_path || !from || !to || [...flags.keys()].some((key) => !['--database', '--from', '--to', '--rpc'].includes(key))) {
  throw new Error('Usage: --database PATH --from BLOCK --to BLOCK [--rpc URL]');
}
const report = await captureChainRange({
  database_path,
  from_block: Number(from),
  to_block: Number(to),
  ...(flags.get('--rpc') ? { rpc_url: flags.get('--rpc')! } : {}),
});
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
