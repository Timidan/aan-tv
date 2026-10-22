import type Database from 'better-sqlite3';

export function daySummary(db: Database.Database, captureId: string, day: string) {
  const from = Date.parse(day), to = from + 86400000;
  const totals = db.prepare("SELECT count(*) AS messages, count(DISTINCT actor) AS distinct_senders, count(DISTINCT recipient) AS distinct_recipients FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<?").get(captureId, from, to) as { messages: number; distinct_senders: number; distinct_recipients: number };
  const kinds = db.prepare("SELECT kind, count(*) AS n FROM explorer_records WHERE capture_id=? AND ts>=? AND ts<? AND coalesce(json_extract(body_json, '$.hidden'), 0) = 0 AND coalesce(json_extract(body_json, '$.tombstoned'), 0) = 0 GROUP BY kind").all(captureId, from, to) as { kind: string; n: number }[];
  const recipients = db.prepare("SELECT recipient AS id, count(*) AS messages, count(DISTINCT actor) AS senders FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY recipient ORDER BY recipient").all(captureId, from, to) as { id: string; messages: number; senders: number }[];
  const senders = db.prepare("SELECT actor AS id, count(*) AS messages, count(DISTINCT recipient) AS recipients FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY actor ORDER BY actor").all(captureId, from, to) as { id: string; messages: number; recipients: number }[];
  // The day's shape by UTC hour, index 0 = 00:00-00:59; an hour with no message is a recorded zero, so all 24 are sent.
  const by_hour = Array<number>(24).fill(0);
  for (const row of db.prepare("SELECT CAST(strftime('%H', ts/1000, 'unixepoch') AS INTEGER) AS hour, count(*) AS n FROM explorer_records WHERE capture_id=? AND kind='interaction' AND ts>=? AND ts<? GROUP BY hour").all(captureId, from, to) as { hour: number; n: number }[]) by_hour[row.hour] = row.n;
  return { capture_id: captureId, day, ...totals, by_kind: Object.fromEntries(kinds.map((k) => [k.kind, k.n])), by_hour, recipients, senders };
}
