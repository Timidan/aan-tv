import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import { canonicalJson, compareText } from '../evidence/canonical.js';
import { openEvidenceWriter } from '../evidence/database.js';
import { DisputePublicCaseSchema, type DisputePublicCase } from './types.js';

interface StoredReceiptProjection {
  schema_version: 1;
  state: 'received' | 'triaged' | 'rejected' | 'expired' | 'closed';
  received_at: string;
  updated_at: string;
  public_case_id: string | null;
}

interface StoredCaseLink {
  schema_version: 1;
  public_case_id: string;
  receipt_storage_key: string;
  opened_at: string;
  closed_at: string | null;
}

export interface DisputeIngestionReport {
  schema_version: 1;
  ingested_at: string;
  receipt_count: number;
  public_case_count: number;
  pending_public_case_count: number;
}

function isEnoent(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
}

async function jsonNames(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name)
      .sort(compareText);
  } catch (error) {
    if (isEnoent(error)) return [];
    throw error;
  }
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

function storedReceipt(value: unknown): StoredReceiptProjection {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Dispute receipt projection was invalid');
  }
  const candidate = value as Partial<StoredReceiptProjection>;
  if (
    candidate.schema_version !== 1
    || !['received', 'triaged', 'rejected', 'expired', 'closed'].includes(candidate.state ?? '')
    || typeof candidate.received_at !== 'string'
    || !Number.isFinite(Date.parse(candidate.received_at))
    || typeof candidate.updated_at !== 'string'
    || !Number.isFinite(Date.parse(candidate.updated_at))
    || !(candidate.public_case_id === null
      || /^case_[a-f0-9]{32}$/.test(candidate.public_case_id ?? ''))
  ) {
    throw new Error('Dispute receipt projection was invalid');
  }
  return candidate as StoredReceiptProjection;
}

function caseLink(value: unknown, caseId: string): StoredCaseLink {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Dispute case link was invalid');
  }
  const candidate = value as Partial<StoredCaseLink>;
  if (
    candidate.schema_version !== 1
    || candidate.public_case_id !== caseId
    || !/^[a-f0-9]{64}$/.test(candidate.receipt_storage_key ?? '')
    || typeof candidate.opened_at !== 'string'
    || !Number.isFinite(Date.parse(candidate.opened_at))
    || !(candidate.closed_at === null
      || (typeof candidate.closed_at === 'string'
        && Number.isFinite(Date.parse(candidate.closed_at))))
  ) {
    throw new Error('Dispute case link was invalid');
  }
  return candidate as StoredCaseLink;
}

export async function ingestDisputeSpool(input: {
  spool_root: string;
  database_path: string;
  now?: () => Date;
}): Promise<DisputeIngestionReport> {
  const root = resolve(input.spool_root);
  const ingestedAt = (input.now ?? (() => new Date()))().toISOString();
  const receiptRecords = new Map<string, StoredReceiptProjection>();
  for (const name of await jsonNames(join(root, 'receipts'))) {
    const key = name.slice(0, -'.json'.length);
    if (!/^[a-f0-9]{64}$/.test(key)) continue;
    receiptRecords.set(key, storedReceipt(await readJson(join(root, 'receipts', name))));
  }

  const cases: Array<{
    value: DisputePublicCase;
    receipt_storage_key: string;
  }> = [];
  let pendingPublicCaseCount = 0;
  for (const name of await jsonNames(join(root, 'public', 'cases'))) {
    const caseId = name.slice(0, -'.json'.length);
    if (!/^case_[a-f0-9]{32}$/.test(caseId)) continue;
    const value = await readJson(join(root, 'public', 'cases', name));
    if (!Value.Check(DisputePublicCaseSchema, value)) {
      throw new Error('Public dispute case projection was invalid');
    }
    let link: StoredCaseLink;
    try {
      link = caseLink(
        await readJson(join(root, 'private', 'cases', name)),
        caseId,
      );
    } catch (error) {
      if (isEnoent(error)) {
        pendingPublicCaseCount += 1;
        continue;
      }
      throw error;
    }
    const receipt = receiptRecords.get(link.receipt_storage_key);
    if (!receipt
      || receipt.public_case_id !== caseId
      || !['triaged', 'closed'].includes(receipt.state)) {
      pendingPublicCaseCount += 1;
      continue;
    }
    cases.push({ value: value as DisputePublicCase, receipt_storage_key: link.receipt_storage_key });
  }

  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    database.transaction(() => {
      const upsertReceipt = database.prepare([
        'insert into dispute_receipts (receipt_storage_key, state, received_at, updated_at,',
        'public_case_id, ingested_at) values (?, ?, ?, ?, ?, ?)',
        'on conflict(receipt_storage_key) do update set state = excluded.state,',
        'updated_at = excluded.updated_at, public_case_id = excluded.public_case_id,',
        'ingested_at = excluded.ingested_at',
        'where dispute_receipts.received_at = excluded.received_at',
        'and dispute_receipts.updated_at <= excluded.updated_at',
        'and (',
        '(dispute_receipts.state = excluded.state',
        'and dispute_receipts.public_case_id is excluded.public_case_id)',
        "or (dispute_receipts.state = 'received' and excluded.state = 'triaged'",
        'and dispute_receipts.public_case_id is null and excluded.public_case_id is not null)',
        "or (dispute_receipts.state = 'received' and excluded.state = 'rejected'",
        'and dispute_receipts.public_case_id is null and excluded.public_case_id is null)',
        "or (dispute_receipts.state = 'received' and excluded.state = 'expired'",
        'and dispute_receipts.public_case_id is null and excluded.public_case_id is null)',
        "or (dispute_receipts.state = 'triaged' and excluded.state = 'closed'",
        'and dispute_receipts.public_case_id = excluded.public_case_id)',
        ')',
      ].join(' '));
      for (const [key, receipt] of receiptRecords) {
        upsertReceipt.run(
          key,
          receipt.state,
          receipt.received_at,
          receipt.updated_at,
          receipt.public_case_id,
          ingestedAt,
        );
        const stored = database.prepare([
          'select state, received_at, updated_at, public_case_id, ingested_at',
          'from dispute_receipts where receipt_storage_key = ?',
        ].join(' ')).get(key) as Record<string, unknown> | undefined;
        const expected = {
          state: receipt.state,
          received_at: receipt.received_at,
          updated_at: receipt.updated_at,
          public_case_id: receipt.public_case_id,
          ingested_at: ingestedAt,
        };
        if (!stored || canonicalJson(stored) !== canonicalJson(expected)) {
          throw new Error('Dispute receipt ledger conflicted with the private spool projection');
        }
      }
      const upsertCase = database.prepare([
        'insert into disputes_public (public_case_id, receipt_storage_key, state, target_kind,',
        'target_id, reason, opened_at, updated_at, closed_at, correction_publication_id,',
        'case_json, ingested_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        'on conflict(public_case_id) do update set state = excluded.state,',
        'updated_at = excluded.updated_at, closed_at = excluded.closed_at,',
        'correction_publication_id = excluded.correction_publication_id,',
        'case_json = excluded.case_json, ingested_at = excluded.ingested_at',
        'where disputes_public.receipt_storage_key = excluded.receipt_storage_key',
        'and disputes_public.target_kind = excluded.target_kind',
        'and disputes_public.target_id = excluded.target_id',
        'and disputes_public.reason = excluded.reason',
        'and disputes_public.opened_at = excluded.opened_at',
        'and disputes_public.updated_at <= excluded.updated_at',
        'and (',
        'disputes_public.state = excluded.state',
        "or (disputes_public.state = 'open'",
        "and excluded.state in ('under_review', 'resolved', 'closed'))",
        "or (disputes_public.state = 'under_review'",
        "and excluded.state in ('resolved', 'closed'))",
        "or (disputes_public.state = 'resolved' and excluded.state = 'closed')",
        ')',
      ].join(' '));
      for (const item of cases) {
        const dispute = item.value;
        upsertCase.run(
          dispute.public_case_id,
          item.receipt_storage_key,
          dispute.state,
          dispute.target.kind,
          dispute.target.id,
          dispute.reason,
          dispute.opened_at,
          dispute.updated_at,
          dispute.closed_at,
          dispute.correction_publication_id,
          canonicalJson(dispute),
          ingestedAt,
        );
        const stored = database.prepare([
          'select receipt_storage_key, state, target_kind, target_id, reason, opened_at,',
          'updated_at, closed_at, correction_publication_id, case_json, ingested_at',
          'from disputes_public where public_case_id = ?',
        ].join(' ')).get(dispute.public_case_id) as Record<string, unknown> | undefined;
        const expected = {
          receipt_storage_key: item.receipt_storage_key,
          state: dispute.state,
          target_kind: dispute.target.kind,
          target_id: dispute.target.id,
          reason: dispute.reason,
          opened_at: dispute.opened_at,
          updated_at: dispute.updated_at,
          closed_at: dispute.closed_at,
          correction_publication_id: dispute.correction_publication_id,
          case_json: canonicalJson(dispute),
          ingested_at: ingestedAt,
        };
        if (!stored || canonicalJson(stored) !== canonicalJson(expected)) {
          throw new Error('Public dispute ledger conflicted with the private spool projection');
        }
      }
    }).immediate();
  } finally {
    database.close();
  }
  return {
    schema_version: 1,
    ingested_at: ingestedAt,
    receipt_count: receiptRecords.size,
    public_case_count: cases.length,
    pending_public_case_count: pendingPublicCaseCount,
  };
}
