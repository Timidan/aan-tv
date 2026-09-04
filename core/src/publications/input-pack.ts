import { access, mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import {
  openAcceptedCapture,
  QueryDocuments,
  replayEvidence,
  verifyRawCapture,
  type AcceptedCapture,
} from '../capture/index.js';
import {
  sha256Bytes,
  syncDirectory,
  writeChecksumInventory,
  writeDurableFile,
} from '../capture/files.js';
import {
  CaptureAttemptSchema,
  SourceCapabilityContractSchema,
  type CaptureAttempt,
  type SourceCapabilityContract,
} from '../contracts/index.js';
import type { VaraSourceProbeReport } from '../capture/probe.js';
import { canonicalJson, compareText } from '../evidence/canonical.js';
import {
  EditorialInputCollectionSchema,
  type EditorialInput,
} from '../editorial/types.js';
import { checksumFiles, listRegularFiles, verifyChecksumEntries } from './checksums.js';
import {
  InputPackSchema,
  MethodConfigSchema,
  MethodReleaseSchema,
  type InputPack,
  type MethodConfig,
  type MethodRelease,
} from './types.js';

const RAW_PUBLIC_FILES = new Set([
  'attempt.json',
  'capability-contract.json',
  'health-after.json',
  'probe-report.json',
  'requests.json',
  'run-context.json',
]);
const SECRET_HEADER = /^(?:authorization|cookie|proxy-authorization|set-cookie|x-api-key)$/i;
const SECRET_QUERY = /^(?:access_token|api_key|key|secret|token)$/i;

export interface ExportInputPackInput {
  database_path: string;
  attempt_id: string;
  output_path: string;
  method_config: MethodConfig;
  method_release: MethodRelease;
  method_source: Uint8Array;
  editorial_inputs: readonly EditorialInput[];
}

export interface InputPackVerification {
  input_pack_sha256: string;
  attempt_id: string;
  method_config: MethodConfig;
  method_release: MethodRelease;
  raw_path: string;
  capability_contract: SourceCapabilityContract;
  capability_contract_sha256: string;
  accepted_capture: AcceptedCapture | null;
  editorial_inputs: EditorialInput[];
}

function safePublicUrl(value: string, context: string): void {
  const url = new URL(value);
  if (url.username || url.password) throw new Error(context + ' contained URL credentials');
  for (const key of url.searchParams.keys()) {
    if (SECRET_QUERY.test(key)) throw new Error(context + ' contained a secret query parameter');
  }
}

export function assertPublicRequestManifest(value: unknown): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Request manifest was not an object');
  }
  const exchanges = (value as { exchanges?: unknown }).exchanges;
  if (!Array.isArray(exchanges)) throw new Error('Request manifest had no exchanges');
  const failures = (value as { failures?: unknown }).failures;
  if (!Array.isArray(failures)) throw new Error('Request manifest had no failures array');
  if (failures.length > 0) {
    throw new Error('Public input packs cannot contain failed source exchanges or operator errors');
  }
  for (const item of exchanges) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Request exchange was not an object');
    }
    const exchange = item as Record<string, unknown>;
    for (const field of ['request_url', 'response_url']) {
      if (typeof exchange[field] !== 'string') throw new Error('Request URL was invalid');
      safePublicUrl(exchange[field], field);
    }
    for (const field of ['request_headers', 'response_headers']) {
      const headers = exchange[field];
      if (headers === null || typeof headers !== 'object' || Array.isArray(headers)) {
        throw new Error(field + ' was invalid');
      }
      for (const header of Object.keys(headers)) {
        if (SECRET_HEADER.test(header)) throw new Error('Input pack would expose secret header: ' + header);
      }
    }
  }
}

function assertPublicRunContext(value: unknown): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Run context was not an object');
  }
  const config = (value as { config?: unknown }).config;
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('Run context config was not an object');
  }
  for (const [key, entry] of Object.entries(config)) {
    if (/secret|token|password|authorization|cookie|api.?key/i.test(key)) {
      throw new Error('Run context contained a secret-bearing field: ' + key);
    }
    if (key.endsWith('_url') && typeof entry === 'string') safePublicUrl(entry, key);
  }
}

async function writeCanonicalJson(path: string, value: unknown): Promise<void> {
  await writeDurableFile(path, canonicalJson(value));
}

async function copyPublicRaw(input: {
  source_path: string;
  output_path: string;
  attempt: CaptureAttempt;
}): Promise<void> {
  await mkdir(join(input.output_path, 'responses'), { recursive: true });
  const sourceFiles = await listRegularFiles(input.source_path);
  const selected = sourceFiles.filter((path) => (
    RAW_PUBLIC_FILES.has(path) || path.startsWith('responses/')
  ));
  for (const path of selected) {
    if (path === 'attempt.json') continue;
    const bytes = await readFile(join(input.source_path, path));
    if (path === 'requests.json') assertPublicRequestManifest(JSON.parse(bytes.toString('utf8')));
    if (path === 'run-context.json') assertPublicRunContext(JSON.parse(bytes.toString('utf8')));
    await writeDurableFile(join(input.output_path, path), bytes);
  }
  await writeCanonicalJson(join(input.output_path, 'attempt.json'), {
    ...input.attempt,
    raw_root: 'publication-input-pack://raw',
  });
  await writeChecksumInventory(input.output_path);
  await syncDirectory(join(input.output_path, 'responses'));
  await syncDirectory(input.output_path);
}

async function sourceSchemaBytes(rawPath: string): Promise<Uint8Array> {
  const manifest = JSON.parse(
    await readFile(join(rawPath, 'requests.json'), 'utf8'),
  ) as { exchanges?: Array<{ request_id?: string; response_body_path?: string }> };
  const exchange = manifest.exchanges?.find((item) => item.request_id === 'schema');
  if (!exchange?.response_body_path) throw new Error('Captured source schema response was missing');
  const responseRoot = resolve(rawPath, 'responses');
  const path = resolve(rawPath, exchange.response_body_path);
  if (!path.startsWith(responseRoot + '/')) {
    throw new Error('Captured source schema path escaped the response directory');
  }
  return readFile(path);
}

export async function exportInputPack(input: ExportInputPackInput): Promise<InputPackVerification> {
  if (!Value.Check(MethodConfigSchema, input.method_config)) {
    throw new Error('Method config failed its public contract');
  }
  if (!Value.Check(MethodReleaseSchema, input.method_release)) {
    throw new Error('Method release failed its public contract');
  }
  if (sha256Bytes(input.method_source) !== input.method_release.source_release.sha256) {
    throw new Error('Embedded method source did not match method release');
  }
  if (!Value.Check(EditorialInputCollectionSchema, input.editorial_inputs)) {
    throw new Error('Editorial inputs failed their public contract');
  }
  const accepted = await openAcceptedCapture({
    database_path: input.database_path,
    attempt_id: input.attempt_id,
  });
  await mkdir(dirname(input.output_path), { recursive: true });
  await mkdir(input.output_path);
  await copyPublicRaw({
    source_path: accepted.raw_path,
    output_path: join(input.output_path, 'raw'),
    attempt: accepted.attempt,
  });
  await writeDurableFile(
    join(input.output_path, 'capabilities.json'),
    await readFile(join(accepted.raw_path, 'capability-contract.json')),
  );
  await writeDurableFile(
    join(input.output_path, 'source-schema.json'),
    await sourceSchemaBytes(accepted.raw_path),
  );
  for (const [name, query] of [...QueryDocuments].sort(([left], [right]) => compareText(left, right))) {
    await writeDurableFile(join(input.output_path, 'queries', name + '.graphql'), query + '\n');
  }
  await writeCanonicalJson(join(input.output_path, 'method-config.json'), input.method_config);
  await writeCanonicalJson(join(input.output_path, 'method-release.json'), input.method_release);
  await writeDurableFile(
    join(input.output_path, input.method_release.source_release.path),
    input.method_source,
  );
  await writeCanonicalJson(join(input.output_path, 'editorial-inputs.json'), input.editorial_inputs);

  const paths = (await listRegularFiles(input.output_path))
    .filter((path) => path !== 'checksums.json');
  const pack: InputPack = {
    schema_version: 1,
    input_pack_version: 'input-pack-v1',
    algorithm: 'sha256',
    attempt_id: accepted.attempt.attempt_id,
    raw_root: 'raw',
    entries: await checksumFiles(input.output_path, paths),
  };
  if (!Value.Check(InputPackSchema, pack)) throw new Error('Input pack failed its public contract');
  await writeCanonicalJson(join(input.output_path, 'checksums.json'), pack);
  for (const directory of ['queries', input.output_path]) await syncDirectory(
    directory === input.output_path ? directory : join(input.output_path, directory),
  );
  return verifyInputPack(input.output_path);
}

export async function verifyInputPack(
  path: string,
  options: { replay_capture?: boolean } = {},
): Promise<InputPackVerification> {
  const root = resolve(path);
  await access(root);
  const checksumBytes = await readFile(join(root, 'checksums.json'));
  const value = JSON.parse(checksumBytes.toString('utf8')) as unknown;
  if (!Value.Check(InputPackSchema, value)) throw new Error('Input pack failed its public contract');
  const pack = value as InputPack;
  await verifyChecksumEntries(root, pack.entries, ['checksums.json']);
  await verifyRawCapture(join(root, pack.raw_root));
  const rawFiles = (await listRegularFiles(join(root, pack.raw_root)))
    .filter((entry) => entry !== 'checksums.json');
  const unexpectedRaw = rawFiles.filter((entry) => (
    !RAW_PUBLIC_FILES.has(entry) && !entry.startsWith('responses/')
  ));
  if (unexpectedRaw.length > 0) {
    throw new Error('Input pack contained non-public raw files: ' + unexpectedRaw.join(', '));
  }
  assertPublicRequestManifest(JSON.parse(
    await readFile(join(root, pack.raw_root, 'requests.json'), 'utf8'),
  ) as unknown);
  assertPublicRunContext(JSON.parse(
    await readFile(join(root, pack.raw_root, 'run-context.json'), 'utf8'),
  ) as unknown);
  const capabilityBytes = await readFile(join(root, 'capabilities.json'));
  const rawCapabilityBytes = await readFile(
    join(root, pack.raw_root, 'capability-contract.json'),
  );
  if (!capabilityBytes.equals(rawCapabilityBytes)) {
    throw new Error('Input-pack capability contract diverged from the raw capture');
  }
  const capabilityContract = JSON.parse(capabilityBytes.toString('utf8')) as unknown;
  if (!Value.Check(SourceCapabilityContractSchema, capabilityContract)) {
    throw new Error('Input-pack capability contract failed its public contract');
  }
  const methodConfig = JSON.parse(
    await readFile(join(root, 'method-config.json'), 'utf8'),
  ) as unknown;
  const methodRelease = JSON.parse(
    await readFile(join(root, 'method-release.json'), 'utf8'),
  ) as unknown;
  const editorialInputs = JSON.parse(
    await readFile(join(root, 'editorial-inputs.json'), 'utf8'),
  ) as unknown;
  if (!Value.Check(MethodConfigSchema, methodConfig)) throw new Error('Method config failed its public contract');
  if (!Value.Check(MethodReleaseSchema, methodRelease)) throw new Error('Method release failed its public contract');
  if (!Value.Check(EditorialInputCollectionSchema, editorialInputs)) {
    throw new Error('Editorial inputs failed their public contract');
  }
  const release = methodRelease as MethodRelease;
  const sourceBytes = await readFile(join(root, release.source_release.path));
  if (sha256Bytes(sourceBytes) !== release.source_release.sha256) {
    throw new Error('Embedded method source checksum mismatch');
  }
  const rawPath = join(root, pack.raw_root);
  const attempt = JSON.parse(
    await readFile(join(rawPath, 'attempt.json'), 'utf8'),
  ) as unknown;
  if (!Value.Check(CaptureAttemptSchema, attempt)) {
    throw new Error('Portable capture attempt failed its public contract');
  }
  if (attempt.attempt_id !== pack.attempt_id
    || attempt.raw_root !== 'publication-input-pack://raw') {
    throw new Error('Portable capture identity did not match its input pack');
  }
  if (attempt.source_id !== 'vara-agent-network'
    || attempt.disposition !== 'captured'
    || attempt.completed_at === null
    || attempt.evidence_cutoff_block === null) {
    throw new Error('Portable capture was not an accepted Vara attempt');
  }
  const capabilityContractSha256 = sha256Bytes(capabilityBytes);
  if (attempt.capability_contract_sha256 !== capabilityContractSha256) {
    throw new Error('Portable capture capability anchor did not match its input pack');
  }
  const reportBytes = await readFile(join(rawPath, 'probe-report.json'));
  const recordedReport = JSON.parse(reportBytes.toString('utf8')) as VaraSourceProbeReport;
  if (canonicalJson(recordedReport.capability_contract) !== canonicalJson(capabilityContract)) {
    throw new Error('Probe report capability contract diverged from its input pack');
  }
  let acceptedCapture: AcceptedCapture | null = null;
  if (options.replay_capture === true) {
    const replay = await replayEvidence({ raw_path: rawPath });
    if (replay.report.source_id !== attempt.source_id
      || replay.report.evidence_cutoff_block !== attempt.evidence_cutoff_block) {
      throw new Error('Portable capture report diverged from its accepted attempt');
    }
    acceptedCapture = {
      attempt,
      report: replay.report,
      health_after: replay.health_after,
      raw_path: rawPath,
      report_sha256: sha256Bytes(reportBytes),
      inventory_sha256: sha256Bytes(await readFile(join(rawPath, 'checksums.json'))),
    };
  }
  return {
    input_pack_sha256: sha256Bytes(checksumBytes),
    attempt_id: pack.attempt_id,
    method_config: methodConfig as MethodConfig,
    method_release: release,
    raw_path: rawPath,
    capability_contract: capabilityContract as SourceCapabilityContract,
    capability_contract_sha256: capabilityContractSha256,
    accepted_capture: acceptedCapture,
    editorial_inputs: editorialInputs as EditorialInput[],
  };
}
