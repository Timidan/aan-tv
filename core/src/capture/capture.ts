import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import {
  CaptureAttemptSchema,
  OperationalStatusSchema,
  SourceCapabilityContractSchema,
  type CaptureAttempt,
  type OperationalStatus,
  type SourceCapabilityContract,
} from '../contracts/index.js';
import {
  atomicWriteJson,
  sha256Bytes,
  syncDirectory,
  verifyRawCapture,
  writeChecksumInventory,
  writeDurableJson,
} from './files.js';
import {
  probeVaraSource,
  SourceGraphqlError,
  SourceHttpStatusError,
  SourceProtocolError,
  type VaraSourceConfig,
  type VaraSourceProbeReport,
} from './probe.js';
import { querySetSha256 } from './queries.js';
import { FrozenReplayAdapter, RecordingSourceAdapter } from './recording.js';
import {
  SourceResponseTooLargeError,
  SourceTransportError,
  type SourceAdapter,
  type SourceRequest,
  type SourceResponse,
} from './source.js';
import { CaptureStore, type StoredAttempt } from './store.js';
import { canonicalJson } from '../evidence/canonical.js';

export type CaptureCommitStage =
  | 'during_artifact_commit'
  | 'before_raw_commit'
  | 'after_raw_commit'
  | 'after_db_commit'
  | 'after_status_commit';

export interface CaptureInput {
  adapter: SourceAdapter;
  config: VaraSourceConfig;
  state_root: string;
  database_path?: string;
  raw_root?: string;
  staging_root?: string;
  idempotency_key: string;
  attempt_id?: () => string;
  now?: () => Date;
  failpoint?: (stage: CaptureCommitStage) => void | Promise<void>;
}

export interface ReplayInput {
  raw_path: string;
}

export interface CaptureResult {
  reused: boolean;
  attempt: CaptureAttempt;
  report: VaraSourceProbeReport;
  health_after: Record<string, unknown>;
  status: OperationalStatus;
  raw_path: string;
}

export interface RejectedCaptureResult {
  reused: boolean;
  attempt: CaptureAttempt;
  report: VaraSourceProbeReport | null;
  health_after: Record<string, unknown> | null;
  status: OperationalStatus;
  raw_path: string;
}

export class CaptureRejectedError extends Error {
  constructor(readonly result: RejectedCaptureResult) {
    super(
      'Capture ' + result.attempt.attempt_id + ' ended as '
      + result.attempt.disposition + ': ' + result.attempt.reason_codes.join(', '),
    );
    this.name = 'CaptureRejectedError';
  }
}

export interface ReplayResult {
  report: VaraSourceProbeReport;
  health_after: Record<string, unknown>;
}

export interface AcceptedCapture {
  attempt: CaptureAttempt;
  report: VaraSourceProbeReport;
  health_after: Record<string, unknown>;
  raw_path: string;
  report_sha256: string;
  inventory_sha256: string;
}

export interface AcceptedCaptureInput {
  database_path: string;
  attempt_id: string;
}

export interface RecoveryResult {
  recovered_attempt_ids: string[];
  unresolved_attempt_ids: string[];
  recovery_errors: Array<{ attempt_id: string; message: string }>;
  projection_errors: Array<{ attempt_id: string; message: string }>;
  projected_attempt_id: string | null;
}

export interface RecoveryInput {
  state_root: string;
  database_path?: string;
  now?: () => Date;
  stale_after_ms?: number;
}

interface RunContext {
  schema_version: 1;
  observed_at: string;
  query_set_sha256: string;
  config: VaraSourceConfig;
}

interface CaptureFailure {
  schema_version: 1;
  error_name: string;
  error_message: string;
  reason_code: string;
}

interface PublicationClock {
  current_publication_id: string | null;
  publication_evidence_cutoff_block: number | null;
}

const DEFAULT_RUNNING_STALE_AFTER_MS = 15 * 60_000;

function validateAttemptId(value: string): string {
  if (!/^[a-zA-Z0-9_.-]+$/.test(value)) {
    throw new Error('Attempt ID contains unsafe characters');
  }
  return value;
}

function healthAfterRequest(config: VaraSourceConfig): SourceRequest {
  return {
    request_id: 'health-after',
    url: config.health_url,
    method: 'GET',
    timeout_ms: config.timeout_ms,
    max_response_bytes: config.max_response_bytes,
  };
}

function parseJsonResponse(response: SourceResponse): Record<string, unknown> {
  if (response.status < 200 || response.status >= 300) {
    throw new SourceHttpStatusError(response.request_id, response.status);
  }
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(response.body)) as unknown;
  } catch (error) {
    throw new SourceProtocolError(
      response.request_id,
      'Invalid JSON: ' + (error instanceof Error ? error.message : String(error)),
    );
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new SourceProtocolError(response.request_id, 'Response was not a JSON object');
  }
  return value as Record<string, unknown>;
}

function nullableSafeInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function healthAfterReason(
  report: VaraSourceProbeReport,
  healthAfter: Record<string, unknown>,
): string | null {
  const lastProcessed = nullableSafeInteger(healthAfter.lastProcessedBlock);
  const chainHead = nullableSafeInteger(healthAfter.chainHead);
  const lag = nullableSafeInteger(healthAfter.lag);
  const maxLag = nullableSafeInteger(healthAfter.maxLag);
  if (lastProcessed === null || chainHead === null || lag === null || maxLag === null) {
    return 'health_after_incompatible';
  }
  if (healthAfter.ok !== true || lag > maxLag) return 'source_health_degraded';
  if (lastProcessed < report.health.last_processed_block || chainHead < report.health.chain_head) {
    return 'source_cursor_regressed';
  }
  return null;
}

export async function readOperationalStatus(path: string): Promise<OperationalStatus> {
  const value = JSON.parse(await readFile(path, 'utf8')) as unknown;
  if (!Value.Check(OperationalStatusSchema, value)) {
    throw new Error('Operational status failed its public contract: ' + path);
  }
  return value;
}

function isEnoent(error: unknown): boolean {
  return error !== null
    && typeof error === 'object'
    && 'code' in error
    && error.code === 'ENOENT';
}

async function priorPublicationClock(stateRoot: string): Promise<PublicationClock> {
  try {
    const value = await readOperationalStatus(join(stateRoot, 'operations', 'status.json'));
    return {
      current_publication_id: value.current_publication_id,
      publication_evidence_cutoff_block: value.publication_evidence_cutoff_block,
    };
  } catch (error) {
    if (!isEnoent(error)) throw error;
    return {
      current_publication_id: null,
      publication_evidence_cutoff_block: null,
    };
  }
}

function operationalStatus(input: {
  publication: PublicationClock;
  attempt: CaptureAttempt;
  report: VaraSourceProbeReport | null;
  state: OperationalStatus['state'];
}): OperationalStatus {
  const status: OperationalStatus = {
    schema_version: 1,
    observed_at: input.attempt.completed_at ?? input.attempt.started_at,
    attempt_id: input.attempt.attempt_id,
    state: input.state,
    reason_codes: [...input.attempt.reason_codes],
    indexer_head: input.report?.health.last_processed_block ?? null,
    finalized_head: input.report?.finalized.block ?? null,
    current_publication_id: input.publication.current_publication_id,
    publication_evidence_cutoff_block: input.publication.publication_evidence_cutoff_block,
  };
  if (!Value.Check(OperationalStatusSchema, status)) {
    throw new Error('Generated operational status failed its public contract');
  }
  return status;
}

async function readJsonObject(path: string): Promise<Record<string, unknown>> {
  const value = JSON.parse(await readFile(path, 'utf8')) as unknown;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Expected JSON object: ' + path);
  }
  return value as Record<string, unknown>;
}

async function readAttempt(rawPath: string): Promise<CaptureAttempt> {
  const value = JSON.parse(await readFile(join(rawPath, 'attempt.json'), 'utf8')) as unknown;
  if (!Value.Check(CaptureAttemptSchema, value)) {
    throw new Error('Capture attempt artifact failed its public contract');
  }
  return value;
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

async function readReport(rawPath: string): Promise<VaraSourceProbeReport | null> {
  const path = join(rawPath, 'probe-report.json');
  if (!await fileExists(path)) return null;
  return JSON.parse(await readFile(path, 'utf8')) as VaraSourceProbeReport;
}

async function readHealthAfter(rawPath: string): Promise<Record<string, unknown> | null> {
  const path = join(rawPath, 'health-after.json');
  return await fileExists(path) ? readJsonObject(path) : null;
}

async function readAttemptStatus(rawPath: string): Promise<OperationalStatus> {
  return readOperationalStatus(join(rawPath, 'operational-status.json'));
}

async function verifyStoredRaw(stored: StoredAttempt): Promise<void> {
  await verifyRawCapture(stored.raw_path);
  const inventorySha = sha256Bytes(await readFile(join(stored.raw_path, 'checksums.json')));
  if (stored.inventory_sha256 !== inventorySha) {
    throw new Error('Stored checksum inventory hash mismatch');
  }
  const artifactAttempt = await readAttempt(stored.raw_path);
  const { raw_root: artifactRawRoot, ...artifactAttemptFacts } = artifactAttempt;
  const { raw_root: storedRawRoot, ...storedAttemptFacts } = stored.attempt;
  const portableRawRoot = artifactRawRoot === 'publication-input-pack://raw';
  if (
    (!portableRawRoot && artifactRawRoot !== storedRawRoot)
    || canonicalJson(artifactAttemptFacts) !== canonicalJson(storedAttemptFacts)
  ) {
    throw new Error('Stored capture attempt does not match its raw artifact');
  }
  const reportPath = join(stored.raw_path, 'probe-report.json');
  const actualReportSha = await fileExists(reportPath)
    ? sha256Bytes(await readFile(reportPath))
    : null;
  if (stored.report_sha256 !== actualReportSha) {
    throw new Error('Stored report hash does not match its raw artifact');
  }
  const capabilityPath = join(stored.raw_path, 'capability-contract.json');
  const actualCapabilitySha = await fileExists(capabilityPath)
    ? sha256Bytes(await readFile(capabilityPath))
    : null;
  if (stored.attempt.capability_contract_sha256 !== actualCapabilitySha) {
    throw new Error('Stored capability hash does not match its raw artifact');
  }
  if (actualCapabilitySha !== null) {
    const capability = JSON.parse(
      await readFile(capabilityPath, 'utf8'),
    ) as unknown;
    if (!Value.Check(SourceCapabilityContractSchema, capability)) {
      throw new Error('Stored capability contract failed its public schema');
    }
    const report = await readReport(stored.raw_path);
    if (
      report === null
      || JSON.stringify(capability as SourceCapabilityContract)
        !== JSON.stringify(report.capability_contract)
    ) {
      throw new Error('Stored capability contract does not match its probe report');
    }
  }
}

async function loadStoredResult(stored: StoredAttempt): Promise<CaptureResult> {
  if (stored.attempt.disposition !== 'captured') {
    throw new Error('Stored attempt was not captured');
  }
  await verifyStoredRaw(stored);
  const report = await readReport(stored.raw_path);
  const healthAfter = await readHealthAfter(stored.raw_path);
  if (!report || !healthAfter) throw new Error('Captured attempt is missing replay inputs');
  return {
    reused: true,
    attempt: stored.attempt,
    report,
    health_after: healthAfter,
    status: await readAttemptStatus(stored.raw_path),
    raw_path: stored.raw_path,
  };
}

async function loadStoredRejection(stored: StoredAttempt): Promise<CaptureRejectedError> {
  if (stored.attempt.disposition === 'captured' || stored.attempt.disposition === 'running') {
    throw new Error('Stored attempt was not terminally rejected');
  }
  await verifyStoredRaw(stored);
  return new CaptureRejectedError({
    reused: true,
    attempt: stored.attempt,
    report: await readReport(stored.raw_path),
    health_after: await readHealthAfter(stored.raw_path),
    status: await readAttemptStatus(stored.raw_path),
    raw_path: stored.raw_path,
  });
}

export function classifySourceFailure(
  error: unknown,
  fallbackReasonCode = 'source_capture_failed',
): {
  disposition: 'withheld' | 'failed';
  state: 'degraded' | 'unavailable';
  reasonCode: string;
} {
  if (
    error instanceof SourceHttpStatusError
    && (error.status === 429 || error.status >= 500)
  ) {
    return { disposition: 'failed', state: 'unavailable', reasonCode: 'source_unavailable' };
  }
  if (error instanceof SourceHttpStatusError) {
    return { disposition: 'withheld', state: 'degraded', reasonCode: 'source_http_error' };
  }
  if (error instanceof SourceGraphqlError) {
    return { disposition: 'withheld', state: 'degraded', reasonCode: 'source_query_error' };
  }
  if (error instanceof SourceProtocolError) {
    const requestId = error.requestId;
    if (requestId === 'schema' || error.message.includes('schema.')) {
      return { disposition: 'withheld', state: 'degraded', reasonCode: 'schema_incompatible' };
    }
    if (requestId.startsWith('registry') || requestId.startsWith('interactions')) {
      return { disposition: 'withheld', state: 'degraded', reasonCode: 'pagination_incomplete' };
    }
    return { disposition: 'withheld', state: 'degraded', reasonCode: 'source_protocol_error' };
  }
  if (error instanceof SourceResponseTooLargeError) {
    return { disposition: 'failed', state: 'unavailable', reasonCode: 'source_response_too_large' };
  }
  if (error instanceof SourceTransportError) {
    return { disposition: 'failed', state: 'unavailable', reasonCode: 'source_transport_error' };
  }
  return { disposition: 'failed', state: 'unavailable', reasonCode: fallbackReasonCode };
}

function captureFailure(error: unknown, reasonCode: string): CaptureFailure {
  return {
    schema_version: 1,
    error_name: error instanceof Error ? error.name : 'Error',
    error_message: error instanceof Error ? error.message : String(error),
    reason_code: reasonCode,
  };
}

async function commitRawCapture(input: {
  stagingPath: string;
  rawPath: string;
  rawBase: string;
  context: RunContext;
  recording: RecordingSourceAdapter;
  attempt: CaptureAttempt;
  status: OperationalStatus;
  report: VaraSourceProbeReport | null;
  healthAfter: Record<string, unknown> | null;
  failure: CaptureFailure | null;
  failpoint?: (stage: CaptureCommitStage) => void | Promise<void>;
}): Promise<void> {
  await writeDurableJson(join(input.stagingPath, 'run-context.json'), input.context);
  await input.failpoint?.('during_artifact_commit');
  await writeDurableJson(join(input.stagingPath, 'requests.json'), input.recording.manifest());
  if (input.healthAfter) {
    await writeDurableJson(join(input.stagingPath, 'health-after.json'), input.healthAfter);
  }
  if (input.report) {
    await writeDurableJson(join(input.stagingPath, 'probe-report.json'), input.report);
    await writeDurableJson(
      join(input.stagingPath, 'capability-contract.json'),
      input.report.capability_contract,
    );
  }
  if (input.failure) {
    await writeDurableJson(join(input.stagingPath, 'failure.json'), input.failure);
  }
  await writeDurableJson(join(input.stagingPath, 'attempt.json'), input.attempt);
  await writeDurableJson(join(input.stagingPath, 'operational-status.json'), input.status);
  await writeChecksumInventory(input.stagingPath);
  await syncDirectory(join(input.stagingPath, 'responses'));
  await syncDirectory(input.stagingPath);
  await input.failpoint?.('before_raw_commit');
  await rename(input.stagingPath, input.rawPath);
  await syncDirectory(input.rawBase);
}

export async function writeGlobalStatus(
  stateRoot: string,
  candidate: OperationalStatus,
  onlyIfNewer: boolean,
): Promise<boolean> {
  const path = join(stateRoot, 'operations', 'status.json');
  let current: OperationalStatus | null = null;
  try {
    current = await readOperationalStatus(path);
  } catch (error) {
    if (!isEnoent(error)) throw error;
  }
  if (
    onlyIfNewer
    && current
    && (
      current.observed_at > candidate.observed_at
      || (
        current.observed_at === candidate.observed_at
        && current.attempt_id > candidate.attempt_id
      )
    )
  ) return false;
  const publication = current
    ? {
        current_publication_id: current.current_publication_id,
        publication_evidence_cutoff_block: current.publication_evidence_cutoff_block,
      }
    : {
        current_publication_id: candidate.current_publication_id,
        publication_evidence_cutoff_block: candidate.publication_evidence_cutoff_block,
      };
  await atomicWriteJson(path, { ...candidate, ...publication });
  return true;
}

function isStaleAttempt(
  stored: StoredAttempt,
  now: Date,
  staleAfterMs: number,
): boolean {
  const updatedAt = Date.parse(stored.updated_at);
  if (!Number.isFinite(updatedAt)) {
    throw new Error('Running capture has an invalid lease timestamp: ' + stored.attempt.attempt_id);
  }
  return now.getTime() - updatedAt >= staleAfterMs;
}

async function completeStoredRaw(
  store: CaptureStore,
  stored: StoredAttempt,
): Promise<CaptureAttempt> {
  await verifyRawCapture(stored.raw_path);
  const attempt = await readAttempt(stored.raw_path);
  if (attempt.attempt_id !== stored.attempt.attempt_id || attempt.disposition === 'running') {
    throw new Error('Committed raw attempt does not match its running database row');
  }
  const report = await readReport(stored.raw_path);
  const reportSha = report
    ? sha256Bytes(await readFile(join(stored.raw_path, 'probe-report.json')))
    : null;
  const inventorySha = sha256Bytes(await readFile(join(stored.raw_path, 'checksums.json')));
  store.complete(attempt, reportSha, inventorySha);
  return attempt;
}

async function nextRetainedPath(stateRoot: string, attemptId: string): Promise<string> {
  const interruptedRoot = join(stateRoot, 'interrupted');
  await mkdir(interruptedRoot, { recursive: true });
  const preferred = join(interruptedRoot, attemptId + '.partial');
  if (!await fileExists(preferred)) return preferred;
  let suffix = 2;
  while (await fileExists(preferred + '.' + suffix)) suffix += 1;
  return preferred + '.' + suffix;
}

async function retainPartialCapture(
  stateRoot: string,
  attemptId: string,
  sourcePath: string,
): Promise<string> {
  const retainedPath = await nextRetainedPath(stateRoot, attemptId);
  await rename(sourcePath, retainedPath);
  await syncDirectory(dirname(sourcePath));
  await syncDirectory(dirname(retainedPath));
  return retainedPath;
}

async function terminalizeInterruptedAttempt(input: {
  store: CaptureStore;
  stored: StoredAttempt;
  stateRoot: string;
  now: Date;
  retainedPaths: string[];
}): Promise<CaptureAttempt> {
  const completedAt = input.now.toISOString();
  const attempt: CaptureAttempt = {
    ...input.stored.attempt,
    completed_at: completedAt,
    disposition: 'failed',
    evidence_cutoff_block: null,
    capability_contract_sha256: null,
    raw_root: input.stored.raw_path,
    reason_codes: ['capture_interrupted'],
  };
  if (!Value.Check(CaptureAttemptSchema, attempt)) {
    throw new Error('Recovered capture attempt failed its public contract');
  }
  const publication = await priorPublicationClock(input.stateRoot);
  const status = operationalStatus({
    publication,
    attempt,
    report: null,
    state: 'unavailable',
  });
  const recoveryStaging = await mkdtemp(join(
    dirname(input.stored.staging_path),
    input.stored.attempt.attempt_id + '.recovery-',
  ));
  await mkdir(join(recoveryStaging, 'responses'), { recursive: true });
  await writeDurableJson(join(recoveryStaging, 'attempt.json'), attempt);
  await writeDurableJson(join(recoveryStaging, 'operational-status.json'), status);
  await writeDurableJson(join(recoveryStaging, 'failure.json'), {
    schema_version: 1,
    error_name: 'CaptureInterruptedError',
    error_message: 'A stale running attempt ended before a complete checksum inventory was durable',
    reason_code: 'capture_interrupted',
  } satisfies CaptureFailure);
  await writeDurableJson(join(recoveryStaging, 'recovery.json'), {
    schema_version: 1,
    recovered_at: completedAt,
    reason_code: 'capture_interrupted',
    retained_paths: input.retainedPaths,
  });
  await writeChecksumInventory(recoveryStaging);
  await syncDirectory(join(recoveryStaging, 'responses'));
  await syncDirectory(recoveryStaging);
  await rename(recoveryStaging, input.stored.raw_path);
  await syncDirectory(dirname(input.stored.raw_path));

  const inventorySha = sha256Bytes(
    await readFile(join(input.stored.raw_path, 'checksums.json')),
  );
  input.store.complete(attempt, null, inventorySha);
  return attempt;
}

async function recoverStoredAttempt(
  store: CaptureStore,
  stored: StoredAttempt,
  input: {
    stateRoot: string;
    now: Date;
    staleAfterMs: number;
  },
): Promise<CaptureAttempt | null> {
  if (stored.attempt.disposition !== 'running') return null;
  if (!isStaleAttempt(stored, input.now, input.staleAfterMs)) return null;
  const rawExists = await fileExists(stored.raw_path);
  let rawValid = false;
  if (rawExists) {
    try {
      await verifyRawCapture(stored.raw_path);
      rawValid = true;
    } catch {
      rawValid = false;
    }
  }
  if (rawValid) return completeStoredRaw(store, stored);

  const stagingExists = await fileExists(stored.staging_path);
  let stagingValid = false;
  if (stagingExists) {
    try {
      await verifyRawCapture(stored.staging_path);
      stagingValid = true;
    } catch {
      stagingValid = false;
    }
  }

  if (stagingValid) {
    if (rawExists) {
      await retainPartialCapture(input.stateRoot, stored.attempt.attempt_id, stored.raw_path);
    }
    await rename(stored.staging_path, stored.raw_path);
    await syncDirectory(dirname(stored.raw_path));
    return completeStoredRaw(store, stored);
  }

  const retainedPaths: string[] = [];
  if (rawExists) {
    retainedPaths.push(await retainPartialCapture(
      input.stateRoot,
      stored.attempt.attempt_id,
      stored.raw_path,
    ));
  }
  if (stagingExists) {
    retainedPaths.push(await retainPartialCapture(
      input.stateRoot,
      stored.attempt.attempt_id,
      stored.staging_path,
    ));
  }
  const priorRetainedPath = join(
    input.stateRoot,
    'interrupted',
    stored.attempt.attempt_id + '.partial',
  );
  if (retainedPaths.length === 0 && await fileExists(priorRetainedPath)) {
    retainedPaths.push(priorRetainedPath);
  }
  return terminalizeInterruptedAttempt({
    store,
    stored,
    stateRoot: input.stateRoot,
    now: input.now,
    retainedPaths,
  });
}

export async function captureEvidence(input: CaptureInput): Promise<CaptureResult> {
  const now = input.now ?? (() => new Date());
  const started = now();
  const attemptId = validateAttemptId(
    (input.attempt_id ?? (() => started.toISOString().replace(/[^0-9]/g, '') + '-capture'))(),
  );
  const rawBase = input.raw_root ?? join(input.state_root, 'raw');
  const stagingBase = input.staging_root ?? join(input.state_root, 'staging');
  const rawPath = join(rawBase, attemptId);
  const stagingPath = join(stagingBase, attemptId + '.tmp');
  const databasePath = input.database_path ?? join(input.state_root, 'aan-tv.sqlite');
  const publication = await priorPublicationClock(input.state_root);
  const store = await CaptureStore.open(databasePath);

  try {
    let existing = store.findByIdempotencyKey(input.idempotency_key);
    if (existing?.attempt.disposition === 'running') {
      const recovered = await recoverStoredAttempt(store, existing, {
        stateRoot: input.state_root,
        now: started,
        staleAfterMs: DEFAULT_RUNNING_STALE_AFTER_MS,
      });
      if (recovered) {
        await writeGlobalStatus(
          input.state_root,
          await readAttemptStatus(existing.raw_path),
          true,
        );
      }
      existing = store.findByIdempotencyKey(input.idempotency_key);
    }
    if (existing?.attempt.disposition === 'captured') return await loadStoredResult(existing);
    if (existing && existing.attempt.disposition !== 'running') {
      throw await loadStoredRejection(existing);
    }
    if (existing) throw new Error('Capture attempt is still running: ' + existing.attempt.attempt_id);

    await mkdir(rawBase, { recursive: true });
    await mkdir(stagingBase, { recursive: true });
    await mkdir(join(stagingPath, 'responses'), { recursive: true });
    store.start({
      attempt_id: attemptId,
      idempotency_key: input.idempotency_key,
      source_id: 'vara-agent-network',
      started_at: started.toISOString(),
      raw_path: rawPath,
      staging_path: stagingPath,
    });

    const recording = new RecordingSourceAdapter(input.adapter, stagingPath);
    let report: VaraSourceProbeReport | null = null;
    let healthAfter: Record<string, unknown> | null = null;
    let sourceError: unknown = null;
    try {
      report = await probeVaraSource({
        adapter: recording,
        config: input.config,
        now: () => started,
      });
    } catch (error) {
      sourceError = error;
    }
    await recording.settle();
    try {
      healthAfter = parseJsonResponse(
        await recording.request(healthAfterRequest(input.config)),
      );
    } catch (error) {
      sourceError ??= error;
    }
    await recording.settle();

    let disposition: 'captured' | 'withheld' | 'failed' = 'captured';
    let statusState: OperationalStatus['state'] = report?.activity_state === 'quiet'
      ? 'quiet'
      : 'healthy';
    let reasonCode = report?.activity_state === 'quiet'
      ? 'complete_window_no_activity'
      : 'capture_complete';
    if (!sourceError && report?.source_health === 'degraded') {
      disposition = 'withheld';
      statusState = 'degraded';
      reasonCode = 'source_health_degraded';
    }
    if (!sourceError && report && healthAfter) {
      const afterReason = healthAfterReason(report, healthAfter);
      if (afterReason) {
        disposition = 'withheld';
        statusState = 'degraded';
        reasonCode = afterReason;
      }
    }
    if (sourceError) {
      const classified = classifySourceFailure(sourceError);
      disposition = classified.disposition;
      statusState = classified.state;
      reasonCode = classified.reasonCode;
    }

    const completedAt = now().toISOString();
    const capabilityJson = report
      ? JSON.stringify(report.capability_contract, null, 2) + '\n'
      : null;
    const attempt: CaptureAttempt = {
      schema_version: 1,
      attempt_id: attemptId,
      source_id: 'vara-agent-network',
      started_at: started.toISOString(),
      completed_at: completedAt,
      disposition,
      evidence_cutoff_block: report?.evidence_cutoff_block ?? null,
      capability_contract_sha256: capabilityJson ? sha256Bytes(capabilityJson) : null,
      raw_root: rawPath,
      reason_codes: [reasonCode],
    };
    if (!Value.Check(CaptureAttemptSchema, attempt)) {
      throw new Error('Generated capture attempt failed its public contract');
    }
    const status = operationalStatus({ publication, attempt, report, state: statusState });
    const context: RunContext = {
      schema_version: 1,
      observed_at: report?.observed_at ?? started.toISOString(),
      query_set_sha256: querySetSha256(),
      config: input.config,
    };
    const failure = sourceError
      ? captureFailure(sourceError, reasonCode)
      : disposition === 'captured'
        ? null
        : captureFailure(new Error(reasonCode), reasonCode);

    await commitRawCapture({
      stagingPath,
      rawPath,
      rawBase,
      context,
      recording,
      attempt,
      status,
      report,
      healthAfter,
      failure,
      ...(input.failpoint ? { failpoint: input.failpoint } : {}),
    });
    await input.failpoint?.('after_raw_commit');

    const reportSha = report
      ? sha256Bytes(await readFile(join(rawPath, 'probe-report.json')))
      : null;
    const inventorySha = sha256Bytes(await readFile(join(rawPath, 'checksums.json')));
    store.complete(attempt, reportSha, inventorySha);
    await input.failpoint?.('after_db_commit');
    await writeGlobalStatus(input.state_root, status, true);
    await input.failpoint?.('after_status_commit');

    if (disposition !== 'captured' || !report || !healthAfter) {
      throw new CaptureRejectedError({
        reused: false,
        attempt,
        report,
        health_after: healthAfter,
        status,
        raw_path: rawPath,
      });
    }
    return {
      reused: false,
      attempt,
      report,
      health_after: healthAfter,
      status,
      raw_path: rawPath,
    };
  } finally {
    store.close();
  }
}

export async function recoverCaptures(input: RecoveryInput): Promise<RecoveryResult> {
  const now = input.now ?? (() => new Date());
  const staleAfterMs = input.stale_after_ms ?? DEFAULT_RUNNING_STALE_AFTER_MS;
  if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs < 0) {
    throw new Error('Recovery stale_after_ms must be a non-negative safe integer');
  }
  const databasePath = input.database_path ?? join(input.state_root, 'aan-tv.sqlite');
  const store = await CaptureStore.open(databasePath, { mode: 'existing' });
  const recoveredAttemptIds: string[] = [];
  const unresolvedAttemptIds: string[] = [];
  const recoveryErrors: Array<{ attempt_id: string; message: string }> = [];
  const projectionErrors: Array<{ attempt_id: string; message: string }> = [];
  let projectedAttemptId: string | null = null;
  try {
    for (const stored of store.listAttempts()) {
      if (stored.attempt.disposition !== 'running') continue;
      try {
        const recovered = await recoverStoredAttempt(store, stored, {
          stateRoot: input.state_root,
          now: now(),
          staleAfterMs,
        });
        if (recovered) recoveredAttemptIds.push(recovered.attempt_id);
        else unresolvedAttemptIds.push(stored.attempt.attempt_id);
      } catch (error) {
        unresolvedAttemptIds.push(stored.attempt.attempt_id);
        recoveryErrors.push({
          attempt_id: stored.attempt.attempt_id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    store.integrityCheck();

    const terminal = store.listAttempts()
      .filter((stored) => stored.attempt.disposition !== 'running')
      .sort((left, right) => {
        const leftTime = left.attempt.completed_at ?? left.attempt.started_at;
        const rightTime = right.attempt.completed_at ?? right.attempt.started_at;
        return rightTime.localeCompare(leftTime)
          || right.attempt.attempt_id.localeCompare(left.attempt.attempt_id);
      });
    for (const stored of terminal) {
      if (!await fileExists(stored.raw_path)) continue;
      try {
        await verifyRawCapture(stored.raw_path);
        const status = await readAttemptStatus(stored.raw_path);
        if (await writeGlobalStatus(input.state_root, status, true)) {
          projectedAttemptId = status.attempt_id;
        }
        break;
      } catch (error) {
        projectionErrors.push({
          attempt_id: stored.attempt.attempt_id,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return {
      recovered_attempt_ids: recoveredAttemptIds,
      unresolved_attempt_ids: unresolvedAttemptIds,
      recovery_errors: recoveryErrors,
      projection_errors: projectionErrors,
      projected_attempt_id: projectedAttemptId,
    };
  } finally {
    store.close();
  }
}

export async function replayEvidence(input: ReplayInput): Promise<ReplayResult> {
  await verifyRawCapture(input.raw_path);
  const attempt = await readAttempt(input.raw_path);
  if (attempt.disposition !== 'captured') {
    throw new Error('Only complete captured attempts can be replayed');
  }
  const context = JSON.parse(
    await readFile(join(input.raw_path, 'run-context.json'), 'utf8'),
  ) as RunContext;
  if (context.query_set_sha256 !== querySetSha256()) {
    throw new Error('Replay query set does not match the captured query set');
  }
  const replay = await FrozenReplayAdapter.open(input.raw_path);
  const report = await probeVaraSource({
    adapter: replay,
    config: context.config,
    now: () => new Date(context.observed_at),
  });
  const healthAfter = parseJsonResponse(
    await replay.request(healthAfterRequest(context.config)),
  );
  replay.assertComplete();

  const expectedReport = JSON.parse(
    await readFile(join(input.raw_path, 'probe-report.json'), 'utf8'),
  ) as VaraSourceProbeReport;
  const expectedHealthAfter = await readJsonObject(
    join(input.raw_path, 'health-after.json'),
  );
  if (JSON.stringify(report) !== JSON.stringify(expectedReport)) {
    throw new Error('Replay report diverged from captured report');
  }
  if (JSON.stringify(healthAfter) !== JSON.stringify(expectedHealthAfter)) {
    throw new Error('Replay health-after response diverged');
  }
  return { report, health_after: healthAfter };
}

export async function openAcceptedCapture(
  input: AcceptedCaptureInput,
): Promise<AcceptedCapture> {
  if (!/^[a-zA-Z0-9_.-]+$/.test(input.attempt_id)) {
    throw new Error('Attempt ID contains unsafe characters');
  }
  const store = await CaptureStore.open(input.database_path, {
    mode: 'existing',
    access: 'reader',
  });
  try {
    store.integrityCheck();
    const stored = store.findByAttemptId(input.attempt_id);
    if (!stored) throw new Error('Capture attempt was not found: ' + input.attempt_id);
    if (stored.attempt.source_id !== 'vara-agent-network') {
      throw new Error('Accepted capture source was not vara-agent-network');
    }
    if (stored.attempt.disposition !== 'captured') {
      throw new Error('Accepted capture must have disposition captured');
    }
    if (stored.inventory_sha256 === null || stored.report_sha256 === null) {
      throw new Error('Accepted capture is missing database integrity anchors');
    }
    await verifyStoredRaw(stored);
    const replay = await replayEvidence({ raw_path: stored.raw_path });
    if (replay.report.source_id !== stored.attempt.source_id) {
      throw new Error('Accepted capture source identities did not match');
    }
    return {
      attempt: stored.attempt,
      report: replay.report,
      health_after: replay.health_after,
      raw_path: stored.raw_path,
      report_sha256: stored.report_sha256,
      inventory_sha256: stored.inventory_sha256,
    };
  } finally {
    store.close();
  }
}
