import { randomBytes } from 'node:crypto';
import { access, mkdir, readFile, readdir, rmdir, stat, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { Value } from '@sinclair/typebox/value';

import type { Static } from '@sinclair/typebox';
import type { Listing } from '../explorer/listings.js';
import type { DeclarationIntakeItem } from '../explorer/treasury.js';
import { compareText } from '../evidence/canonical.js';
import { writePrivateJson } from './atomic.js';
import {
  publicCaseId,
  receiptStorageKey,
  receiptToken,
  rotatingIpHash,
  type RandomBytes,
} from './receipt.js';
import {
  DisputeIntakeSchema,
  DisputePublicCaseSchema,
  DisputeReceiptSchema,
  PublicCaseIdSchema,
  type DisputeIntake,
  type DisputePublicCase,
  type DisputeReceipt,
} from './types.js';

interface StoredReceipt {
  schema_version: 1;
  state: DisputeReceipt['state'];
  received_at: string;
  updated_at: string;
  public_case_id: string | null;
}

interface RateState {
  schema_version: 1;
  entries: Record<string, string[]>;
}

interface StoredCaseLink {
  schema_version: 1;
  public_case_id: string;
  receipt_storage_key: string;
  opened_at: string;
  closed_at: string | null;
}

interface StoredTriage {
  schema_version: 1;
  operator_id: string;
  decision: 'open' | 'reject';
  public_case_id: string | null;
  decided_at: string;
}

interface StoredClosure {
  schema_version: 1;
  public_case_id: string;
  operator_id: string;
  correction_publication_id: string | null;
  closed_at: string;
}

export interface DisputeRetentionResult {
  schema_version: 1;
  retained_at: string;
  rejected_private_deleted: number;
  expired_private_deleted: number;
  closed_private_deleted: number;
  closed_contacts_deleted: number;
  expired_rate_entries_deleted: number;
}

function isEnoent(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
}

function isEexist(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'EEXIST';
}

async function withPrivateLock<T>(path: string, operation: () => Promise<T>): Promise<T> {
  await mkdir(resolve(path, '..'), { recursive: true, mode: 0o700 });
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      await mkdir(path, { mode: 0o700 });
    } catch (error) {
      if (!isEexist(error)) throw error;
      try {
        const metadata = await stat(path);
        if (Date.now() - metadata.mtimeMs > 5 * 60 * 1_000) {
          await rmdir(path).catch(() => undefined);
          continue;
        }
      } catch (metadataError) {
        if (!isEnoent(metadataError)) throw metadataError;
        continue;
      }
      await delay(10);
      continue;
    }
    try {
      return await operation();
    } finally {
      await rmdir(path);
    }
  }
  throw new Error('Private dispute spool lock remained unavailable');
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8')) as unknown;
}

async function readJsonIfPresent(path: string): Promise<unknown | undefined> {
  try {
    return await readJson(path);
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
}

async function assertAbsent(path: string): Promise<void> {
  try {
    await access(path);
  } catch (error) {
    if (isEnoent(error)) return;
    throw error;
  }
  throw new Error('Random dispute identity collided with an existing record');
}

async function deleteIfPresent(path: string): Promise<boolean> {
  try {
    await unlink(path);
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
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

export class DisputeSpool {
  readonly #root: string;
  readonly #secret: Uint8Array | undefined;
  readonly #now: () => Date;
  readonly #random: RandomBytes;
  #rateQueue: Promise<void> = Promise.resolve();

  constructor(input: {
    root: string;
    rate_limit_secret?: Uint8Array;
    now?: () => Date;
    random_bytes?: RandomBytes;
  }) {
    if (input.rate_limit_secret && input.rate_limit_secret.length < 32) {
      throw new Error('Dispute rate-limit secret must contain at least 256 bits');
    }
    this.#root = resolve(input.root);
    this.#secret = input.rate_limit_secret;
    this.#now = input.now ?? (() => new Date());
    this.#random = input.random_bytes ?? randomBytes;
  }

  async #limit(ipAddress: string) {
    if (!this.#secret) throw new Error('Dispute submission rate-limit secret was unavailable');
    const now = this.#now().toISOString();
    const ipHash = rotatingIpHash(this.#secret, ipAddress, now);
    const previousDay = new Date(Date.parse(now) - 24 * 60 * 60 * 1_000).toISOString();
    const previousIpHash = rotatingIpHash(this.#secret, ipAddress, previousDay);
    await this.#consumeRate([ipHash, previousIpHash], now);
    return { now, ipHash };
  }

  async list(input: Static<typeof Listing>, ipAddress: string, extra?: { signature_verified?: boolean; signer_hex?: string | null }) {
    const { now } = await this.#limit(ipAddress);
    const key = receiptStorageKey(receiptToken(this.#random));
    const path = join(this.#root, 'private', 'listings', key + '.json');
    await assertAbsent(path);
    const receipt = {
      received_at: now,
      signature_provided: !!input.signature,
      signature_verified: extra?.signature_verified ?? false,
    };
    await writePrivateJson(path, {
      schema_version: 1,
      ...input,
      ...(extra?.signer_hex ? { signer_hex: extra.signer_hex } : {}),
      ...receipt,
    });
    return receipt;
  }

  async declare(input: DeclarationIntakeItem, ipAddress: string, extra: { signature_verified: boolean; beneficiary_hex: string | null }) {
    const { now } = await this.#limit(ipAddress);
    const key = receiptStorageKey(receiptToken(this.#random));
    const path = join(this.#root, 'private', 'declarations', key + '.json');
    await assertAbsent(path);
    const receipt = {
      received_at: now,
      signature_verified: extra.signature_verified,
      beneficiary_hex: extra.beneficiary_hex,
    };
    await writePrivateJson(path, { schema_version: 1, ...input, ...receipt });
    return receipt;
  }

  async submit(value: unknown, ipAddress: string): Promise<DisputeReceipt> {
    if (!Value.Check(DisputeIntakeSchema, value)) {
      throw new Error('Dispute submission failed its public contract');
    }
    const input = value as DisputeIntake;
    const { now, ipHash } = await this.#limit(ipAddress);
    const token = receiptToken(this.#random);
    const key = receiptStorageKey(token);
    const receiptPath = join(this.#root, 'receipts', key + '.json');
    const submissionPath = join(this.#root, 'private', 'submissions', key + '.json');
    const contactPath = join(this.#root, 'private', 'contacts', key + '.json');
    await Promise.all([
      assertAbsent(receiptPath),
      assertAbsent(submissionPath),
      assertAbsent(contactPath),
    ]);
    const { private_contact: contact, honeypot: _honeypot, ...submission } = input;
    void _honeypot;
    try {
      await writePrivateJson(submissionPath, {
        ...submission,
        received_at: now,
        ip_hash: ipHash,
      });
      if (contact !== null) await writePrivateJson(contactPath, {
        schema_version: 1,
        private_contact: contact,
        received_at: now,
      });
      const stored: StoredReceipt = {
        schema_version: 1,
        state: 'received',
        received_at: now,
        updated_at: now,
        public_case_id: null,
      };
      await writePrivateJson(receiptPath, stored);
      return this.#publicReceipt(token, stored);
    } catch (error) {
      const cleanup = await Promise.allSettled([
        deleteIfPresent(submissionPath),
        deleteIfPresent(contactPath),
        deleteIfPresent(receiptPath),
      ]);
      const failures = cleanup
        .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
        .map((result) => result.reason);
      if (failures.length > 0) {
        throw new AggregateError(failures, 'Private dispute cleanup failed', { cause: error });
      }
      throw error;
    }
  }

  async status(token: string): Promise<DisputeReceipt> {
    return this.#publicReceipt(token, await this.#storedReceipt(token));
  }

  async publicStatus(caseId: string): Promise<DisputePublicCase> {
    if (!Value.Check(PublicCaseIdSchema, caseId)) throw new Error('Public case was unavailable');
    const value = await readJson(join(this.#root, 'public', 'cases', caseId + '.json'));
    if (!Value.Check(DisputePublicCaseSchema, value)) throw new Error('Public case was unavailable');
    return value as DisputePublicCase;
  }

  async triage(input: {
    receipt_token: string;
    operator_id: string;
    decision: 'open' | 'reject';
  }): Promise<{ receipt: DisputeReceipt; public_case: DisputePublicCase | null }> {
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(input.operator_id)) {
      throw new Error('Triage operator ID was invalid');
    }
    const key = receiptStorageKey(input.receipt_token);
    const stored = await this.#storedReceipt(input.receipt_token);
    const triagePath = join(this.#root, 'private', 'triage', key + '.json');
    const existingTriage = await readJsonIfPresent(triagePath);
    let triage: StoredTriage;
    if (existingTriage === undefined) {
      if (stored.state !== 'received') throw new Error('Dispute receipt was already triaged');
      const now = this.#now().toISOString();
      triage = {
        schema_version: 1,
        operator_id: input.operator_id,
        decision: input.decision,
        public_case_id: input.decision === 'open' ? publicCaseId(this.#random) : null,
        decided_at: now,
      };
      if (triage.public_case_id) {
        await assertAbsent(join(this.#root, 'public', 'cases', triage.public_case_id + '.json'));
      }
      // This intent record makes the multi-file operation resumable after interruption.
      await writePrivateJson(triagePath, triage);
    } else {
      const candidate = existingTriage as Partial<StoredTriage>;
      if (
        candidate.schema_version !== 1
        || candidate.operator_id !== input.operator_id
        || candidate.decision !== input.decision
        || typeof candidate.decided_at !== 'string'
        || !Number.isFinite(Date.parse(candidate.decided_at))
        || !(candidate.public_case_id === null
          || /^case_[a-f0-9]{32}$/.test(candidate.public_case_id ?? ''))
        || (candidate.decision === 'open') !== (candidate.public_case_id !== null)
      ) {
        throw new Error('Dispute receipt had a conflicting triage operation');
      }
      triage = candidate as StoredTriage;
      if (
        !['received', triage.decision === 'open' ? 'triaged' : 'rejected'].includes(stored.state)
        || stored.public_case_id !== (stored.state === 'received' ? null : triage.public_case_id)
      ) {
        throw new Error('Dispute receipt had a conflicting triage state');
      }
    }
    const submission = await readJson(
      join(this.#root, 'private', 'submissions', key + '.json'),
    ) as Partial<DisputeIntake>;
    if (!submission.target || !submission.reason) throw new Error('Private dispute record was invalid');
    let publicCase: DisputePublicCase | null = null;
    if (triage.decision === 'open') {
      const caseId = triage.public_case_id;
      if (!caseId) throw new Error('Open dispute triage omitted its public case ID');
      const casePath = join(this.#root, 'public', 'cases', caseId + '.json');
      publicCase = {
        schema_version: 1,
        public_case_id: caseId,
        state: 'open',
        target: submission.target,
        reason: submission.reason,
        opened_at: triage.decided_at,
        updated_at: triage.decided_at,
        closed_at: null,
        correction_publication_id: null,
      };
      if (!Value.Check(DisputePublicCaseSchema, publicCase)) {
        throw new Error('Triaged public case failed its public contract');
      }
      await writePrivateJson(join(this.#root, 'private', 'cases', caseId + '.json'), {
        schema_version: 1,
        public_case_id: caseId,
        receipt_storage_key: key,
        opened_at: triage.decided_at,
        closed_at: null,
      } satisfies StoredCaseLink);
      await writePrivateJson(casePath, publicCase);
    }
    const next: StoredReceipt = {
      ...stored,
      state: publicCase ? 'triaged' : 'rejected',
      updated_at: triage.decided_at,
      public_case_id: publicCase?.public_case_id ?? null,
    };
    await writePrivateJson(join(this.#root, 'receipts', key + '.json'), next);
    return { receipt: this.#publicReceipt(input.receipt_token, next), public_case: publicCase };
  }

  async closeCase(input: {
    public_case_id: string;
    operator_id: string;
    correction_publication_id: string | null;
  }): Promise<DisputePublicCase> {
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(input.operator_id)) {
      throw new Error('Case operator ID was invalid');
    }
    const current = await this.publicStatus(input.public_case_id);
    const linkPath = join(this.#root, 'private', 'cases', input.public_case_id + '.json');
    const link = await readJson(linkPath) as Partial<StoredCaseLink>;
    if (
      link.schema_version !== 1
      || link.public_case_id !== input.public_case_id
      || !/^[a-f0-9]{64}$/.test(link.receipt_storage_key ?? '')
      || typeof link.opened_at !== 'string'
      || !(link.closed_at === null
        || (typeof link.closed_at === 'string' && Number.isFinite(Date.parse(link.closed_at))))
    ) {
      throw new Error('Private dispute case link was invalid');
    }
    const storedLink = link as StoredCaseLink;
    const closurePath = join(this.#root, 'private', 'closures', input.public_case_id + '.json');
    const existingClosure = await readJsonIfPresent(closurePath);
    let closure: StoredClosure;
    if (existingClosure === undefined) {
      if (current.state === 'closed') throw new Error('Closed dispute case omitted its operation record');
      closure = {
        schema_version: 1,
        public_case_id: input.public_case_id,
        operator_id: input.operator_id,
        correction_publication_id: input.correction_publication_id,
        closed_at: this.#now().toISOString(),
      };
      // This intent record makes the multi-file operation resumable after interruption.
      await writePrivateJson(closurePath, closure);
    } else {
      const candidate = existingClosure as Partial<StoredClosure>;
      if (
        candidate.schema_version !== 1
        || candidate.public_case_id !== input.public_case_id
        || candidate.operator_id !== input.operator_id
        || candidate.correction_publication_id !== input.correction_publication_id
        || typeof candidate.closed_at !== 'string'
        || !Number.isFinite(Date.parse(candidate.closed_at))
      ) {
        throw new Error('Public dispute case had a conflicting closure operation');
      }
      closure = candidate as StoredClosure;
    }
    const closed: DisputePublicCase = {
      ...current,
      state: 'closed',
      updated_at: closure.closed_at,
      closed_at: closure.closed_at,
      correction_publication_id: input.correction_publication_id,
    };
    if (!Value.Check(DisputePublicCaseSchema, closed)) {
      throw new Error('Closed public case failed its public contract');
    }
    const receiptPath = join(this.#root, 'receipts', storedLink.receipt_storage_key + '.json');
    const receipt = await readJson(receiptPath) as StoredReceipt;
    if (
      receipt.public_case_id !== input.public_case_id
      || !['triaged', 'closed'].includes(receipt.state)
      || (current.state === 'closed'
        && (current.closed_at !== closure.closed_at
          || current.correction_publication_id !== input.correction_publication_id))
      || (storedLink.closed_at !== null && storedLink.closed_at !== closure.closed_at)
    ) {
      throw new Error('Public dispute case receipt link was invalid');
    }
    await writePrivateJson(join(this.#root, 'public', 'cases', input.public_case_id + '.json'), closed);
    await writePrivateJson(receiptPath, {
      ...receipt,
      state: 'closed',
      updated_at: closure.closed_at,
    } satisfies StoredReceipt);
    await writePrivateJson(
      linkPath,
      { ...storedLink, closed_at: closure.closed_at } satisfies StoredCaseLink,
    );
    return closed;
  }

  async retain(): Promise<DisputeRetentionResult> {
    const retainedAt = this.#now().toISOString();
    const nowMs = Date.parse(retainedAt);
    const rejectedCutoff = nowMs - 7 * 24 * 60 * 60 * 1_000;
    const receivedCutoff = nowMs - 30 * 24 * 60 * 60 * 1_000;
    const contactCutoff = nowMs - 90 * 24 * 60 * 60 * 1_000;
    let rejectedPrivateDeleted = 0;
    let expiredPrivateDeleted = 0;
    let closedPrivateDeleted = 0;
    let closedContactsDeleted = 0;
    let expiredRateEntriesDeleted = 0;

    for (const name of await jsonNames(join(this.#root, 'private', 'triage'))) {
      const key = name.slice(0, -'.json'.length);
      if (!/^[a-f0-9]{64}$/.test(key)) continue;
      const path = join(this.#root, 'private', 'triage', name);
      const record = await readJson(path) as {
        decision?: unknown;
        decided_at?: unknown;
      };
      const decidedAt = typeof record.decided_at === 'string'
        ? Date.parse(record.decided_at)
        : Number.NaN;
      if (
        record.decision !== 'reject'
        || !Number.isFinite(decidedAt)
        || decidedAt > rejectedCutoff
      ) continue;
      const deleted = await Promise.all([
        deleteIfPresent(join(this.#root, 'private', 'submissions', name)),
        deleteIfPresent(join(this.#root, 'private', 'contacts', name)),
        deleteIfPresent(path),
      ]);
      if (deleted.some(Boolean)) rejectedPrivateDeleted += 1;
    }

    for (const name of await jsonNames(join(this.#root, 'private', 'cases'))) {
      const link = await readJson(join(this.#root, 'private', 'cases', name)) as Partial<StoredCaseLink>;
      const closedAt = typeof link.closed_at === 'string'
        ? Date.parse(link.closed_at)
        : Number.NaN;
      if (
        !/^case_[a-f0-9]{32}\.json$/.test(name)
        || !/^[a-f0-9]{64}$/.test(link.receipt_storage_key ?? '')
        || !Number.isFinite(closedAt)
        || closedAt > contactCutoff
      ) continue;
      const submissionDeleted = await deleteIfPresent(
        join(this.#root, 'private', 'submissions', link.receipt_storage_key + '.json'),
      );
      const contactDeleted = await deleteIfPresent(
        join(this.#root, 'private', 'contacts', link.receipt_storage_key + '.json'),
      );
      if (submissionDeleted || contactDeleted) closedPrivateDeleted += 1;
      if (contactDeleted) closedContactsDeleted += 1;
    }

    const listings = join(this.#root, 'private', 'listings');
    for (const name of await jsonNames(listings)) {
      const path = join(listings, name);
      const item = await readJson(path) as { received_at: string };
      if (Date.parse(item.received_at) <= receivedCutoff && await deleteIfPresent(path)) expiredPrivateDeleted++;
    }

    for (const name of await jsonNames(join(this.#root, 'receipts'))) {
      const key = name.slice(0, -'.json'.length);
      if (!/^[a-f0-9]{64}$/.test(key)) continue;
      const path = join(this.#root, 'receipts', name);
      const receipt = await readJson(path) as Partial<StoredReceipt>;
      const receivedAtText = receipt.received_at;
      const receivedAt = typeof receivedAtText === 'string'
        ? Date.parse(receivedAtText)
        : Number.NaN;
      if (
        receipt.schema_version !== 1
        || receipt.state !== 'received'
        || receipt.public_case_id !== null
        || !Number.isFinite(receivedAt)
        || receivedAt > receivedCutoff
      ) continue;
      const deleted = await Promise.all([
        deleteIfPresent(join(this.#root, 'private', 'submissions', name)),
        deleteIfPresent(join(this.#root, 'private', 'contacts', name)),
      ]);
      await writePrivateJson(path, {
        schema_version: 1,
        state: 'expired',
        received_at: receivedAtText as string,
        updated_at: retainedAt,
        public_case_id: null,
      } satisfies StoredReceipt);
      if (deleted.some(Boolean)) expiredPrivateDeleted += 1;
    }

    await withPrivateLock(join(this.#root, 'rate', '.lock'), async () => {
      const ratePath = join(this.#root, 'rate', 'state.json');
      try {
        const state = await readJson(ratePath) as Partial<RateState>;
        if (state.schema_version !== 1 || !state.entries || typeof state.entries !== 'object') {
          throw new Error('Dispute rate state was invalid');
        }
        const active: Record<string, string[]> = {};
        const rateCutoff = nowMs - 60 * 60 * 1_000;
        for (const [key, timestamps] of Object.entries(state.entries)
          .sort(([left], [right]) => compareText(left, right))) {
          const retained = (timestamps ?? []).filter((timestamp) => {
            const observedAt = Date.parse(timestamp);
            return Number.isFinite(observedAt) && observedAt > rateCutoff;
          });
          expiredRateEntriesDeleted += (timestamps ?? []).length - retained.length;
          if (retained.length > 0) active[key] = retained;
        }
        if (expiredRateEntriesDeleted > 0) {
          await writePrivateJson(ratePath, { schema_version: 1, entries: active });
        }
      } catch (error) {
        if (!isEnoent(error)) throw error;
      }
    });

    return {
      schema_version: 1,
      retained_at: retainedAt,
      rejected_private_deleted: rejectedPrivateDeleted,
      expired_private_deleted: expiredPrivateDeleted,
      closed_private_deleted: closedPrivateDeleted,
      closed_contacts_deleted: closedContactsDeleted,
      expired_rate_entries_deleted: expiredRateEntriesDeleted,
    };
  }

  async #consumeRate(ipHashes: readonly [string, string], now: string): Promise<void> {
    const operation = this.#rateQueue.then(async () => {
      await withPrivateLock(join(this.#root, 'rate', '.lock'), async () => {
        const path = join(this.#root, 'rate', 'state.json');
        let state: RateState = { schema_version: 1, entries: {} };
        try {
          const value = await readJson(path) as Partial<RateState>;
          if (value.schema_version !== 1 || !value.entries || typeof value.entries !== 'object') {
            throw new Error('Dispute rate state was invalid');
          }
          state = value as RateState;
        } catch (error) {
          if (!isEnoent(error)) throw error;
        }
        const cutoff = Date.parse(now) - 60 * 60 * 1_000;
        const entries: Record<string, string[]> = {};
        for (const [key, timestamps] of Object.entries(state.entries)
          .sort(([left], [right]) => compareText(left, right))) {
          const current = (timestamps ?? [])
            .filter((timestamp) => Date.parse(timestamp) > cutoff);
          if (current.length > 0) entries[key] = current;
        }
        const recent = ipHashes.reduce(
          (count, key) => count + (entries[key]?.length ?? 0),
          0,
        );
        if (recent >= 5) throw new Error('Dispute submission rate limit exceeded');
        entries[ipHashes[0]] = [...(entries[ipHashes[0]] ?? []), now];
        await writePrivateJson(path, { schema_version: 1, entries });
      });
    });
    this.#rateQueue = operation.catch(() => undefined);
    await operation;
  }

  async #storedReceipt(token: string): Promise<StoredReceipt> {
    const value = await readJson(
      join(this.#root, 'receipts', receiptStorageKey(token) + '.json'),
    );
    const candidate = { ...(value as object), receipt_token: token };
    if (!Value.Check(DisputeReceiptSchema, candidate)) throw new Error('Dispute receipt was unavailable');
    const receipt = candidate as DisputeReceipt;
    return {
      schema_version: receipt.schema_version,
      state: receipt.state,
      received_at: receipt.received_at,
      updated_at: receipt.updated_at,
      public_case_id: receipt.public_case_id,
    };
  }

  #publicReceipt(token: string, stored: StoredReceipt): DisputeReceipt {
    const value = { ...stored, receipt_token: token };
    if (!Value.Check(DisputeReceiptSchema, value)) {
      throw new Error('Dispute receipt failed its public contract');
    }
    return value;
  }
}
