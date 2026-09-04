import { readFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import { openAcceptedCapture, type AcceptedCapture } from '../capture/index.js';
import { sha256Bytes } from '../capture/files.js';
import type { CaptureAttempt } from '../contracts/index.js';
import type { RecordedExchange, RequestManifest } from '../capture/recording.js';
import {
  identityCoverageContractSha256,
  sourceCoverageRules,
} from './coverage.js';
import {
  DeclaredOwnerComparisonSchema,
  IdentitySnapshotSchema,
  ResolvedIdentitySchema,
  type ActorReference,
  type DeclaredOwnerComparison,
  type IdentityDeclaration,
  type IdentityIndex,
  type IdentitySnapshot,
  type ProjectionRecordRef,
  type ProjectedLabel,
  type ResolvedIdentity,
} from './types.js';

interface RegistryApplication {
  id: string;
  handle: string;
  owner: string;
  description: string;
  track: string;
  githubUrl: string;
  skillsHash: string;
  skillsUrl: string;
  idlHash: string;
  idlUrl: string;
  discordAccount: string | null;
  telegramAccount: string | null;
  xAccount: string | null;
  registeredAt: string;
  seasonId: number;
  status: string;
  tags: string[];
  identityCardUpdatedAt: string | null;
}

interface CapturedProjectionRecord {
  evidence: ProjectionRecordRef;
  caller: string;
  caller_handle: string | null;
  caller_kind: string | null;
  callee: string;
  callee_handle: string | null;
}

function asObject(value: unknown, context: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(context + ' was not an object');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, context: string, allowEmpty = true): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new Error(context + ' was not a valid string');
  }
  return value;
}

function asNullableString(value: unknown, context: string): string | null {
  if (value === null) return null;
  return asString(value, context);
}

function canonicalActorId(value: string): string | null {
  return /^0x[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null;
}

function requiredActorId(value: unknown, context: string): string {
  const raw = asString(value, context, false);
  const canonical = canonicalActorId(raw);
  if (!canonical) throw new Error(context + ' was not a 32-byte actor ID');
  return canonical;
}

function registryApplication(value: unknown, context: string): RegistryApplication {
  const row = asObject(value, context);
  const tags = row.tags;
  if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string')) {
    throw new Error(context + '.tags was not a string array');
  }
  if (!Number.isSafeInteger(row.seasonId) || (row.seasonId as number) < 0) {
    throw new Error(context + '.seasonId was not a non-negative safe integer');
  }
  const registeredAt = asString(row.registeredAt, context + '.registeredAt', false);
  const updatedAt = asNullableString(row.identityCardUpdatedAt, context + '.identityCardUpdatedAt');
  if (!/^[0-9]+$/.test(registeredAt) || (updatedAt !== null && !/^[0-9]+$/.test(updatedAt))) {
    throw new Error(context + ' timestamps were not decimal epoch strings');
  }
  return {
    id: requiredActorId(row.id, context + '.id'),
    handle: asString(row.handle, context + '.handle', false),
    owner: requiredActorId(row.owner, context + '.owner'),
    description: asString(row.description, context + '.description'),
    track: asString(row.track, context + '.track'),
    githubUrl: asString(row.githubUrl, context + '.githubUrl'),
    skillsHash: asString(row.skillsHash, context + '.skillsHash'),
    skillsUrl: asString(row.skillsUrl, context + '.skillsUrl'),
    idlHash: asString(row.idlHash, context + '.idlHash'),
    idlUrl: asString(row.idlUrl, context + '.idlUrl'),
    discordAccount: asNullableString(row.discordAccount, context + '.discordAccount'),
    telegramAccount: asNullableString(row.telegramAccount, context + '.telegramAccount'),
    xAccount: asNullableString(row.xAccount, context + '.xAccount'),
    registeredAt,
    seasonId: row.seasonId as number,
    status: asString(row.status, context + '.status', false),
    tags: [...tags] as string[],
    identityCardUpdatedAt: updatedAt,
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => JSON.stringify(key) + ':' + stableJson(item))
      .join(',') + '}';
  }
  return JSON.stringify(value);
}

function projectionKey(reference: ProjectionRecordRef): string {
  return reference.request_id + '|' + reference.json_pointer;
}

async function loadProjectionRecords(input: {
  rawPath: string;
  attempt: CaptureAttempt;
  manifest: RequestManifest;
}): Promise<ReadonlyMap<string, CapturedProjectionRecord>> {
  const exchanges = input.manifest.exchanges.filter((exchange) => (
    /^interactions:(?:current|previous):[1-9][0-9]*$/.test(exchange.request_id)
    || exchange.request_id === 'last-observed'
  ));
  const records = new Map<string, CapturedProjectionRecord>();
  for (const exchange of exchanges) {
    const body = await readFile(responsePath(input.rawPath, exchange));
    if (sha256Bytes(body) !== exchange.response_body_sha256) {
      throw new Error('Projection response hash did not match its manifest');
    }
    const envelope = asObject(JSON.parse(body.toString('utf8')) as unknown, exchange.request_id);
    const data = asObject(envelope.data, exchange.request_id + '.data');
    const connection = asObject(
      data.allInteractions,
      exchange.request_id + '.allInteractions',
    );
    if (!Array.isArray(connection.nodes)) {
      throw new Error(exchange.request_id + '.nodes was not an array');
    }
    for (let nodeIndex = 0; nodeIndex < connection.nodes.length; nodeIndex += 1) {
      const row = asObject(connection.nodes[nodeIndex], exchange.request_id + '.nodes[' + nodeIndex + ']');
      const evidence: ProjectionRecordRef = {
        attempt_id: input.attempt.attempt_id,
        request_id: exchange.request_id,
        response_body_sha256: exchange.response_body_sha256,
        json_pointer: '/data/allInteractions/nodes/' + nodeIndex,
      };
      records.set(projectionKey(evidence), {
        evidence,
        caller: requiredActorId(row.caller, exchange.request_id + '.caller'),
        caller_handle: asNullableString(row.callerHandle, exchange.request_id + '.callerHandle'),
        caller_kind: row.callerKind === undefined
          ? null
          : asNullableString(row.callerKind, exchange.request_id + '.callerKind'),
        callee: requiredActorId(row.callee, exchange.request_id + '.callee'),
        callee_handle: asNullableString(row.calleeHandle, exchange.request_id + '.calleeHandle'),
      });
    }
  }
  return records;
}

function projectionLabels(input: {
  reference: ActorReference;
  canonical: string | null;
  attemptId: string;
  records: ReadonlyMap<string, CapturedProjectionRecord>;
}): { label: ProjectedLabel; kind: ProjectedLabel } {
  const projection = input.reference.projection;
  if (!projection) return { label: null, kind: null };
  if (input.canonical === null) {
    throw new Error('Projection evidence cannot be attached to a malformed actor ID');
  }
  if (projection.evidence.attempt_id !== input.attemptId) {
    throw new Error('Projection evidence attempt did not match the identity snapshot');
  }
  const record = input.records.get(projectionKey(projection.evidence));
  if (
    !record
    || record.evidence.response_body_sha256 !== projection.evidence.response_body_sha256
  ) {
    throw new Error('Projection evidence did not resolve to a captured interaction record');
  }
  const expectedAddress = projection.role === 'caller' ? record.caller : record.callee;
  const expectedHandle = projection.role === 'caller'
    ? record.caller_handle
    : record.callee_handle;
  const expectedKind = projection.role === 'caller' ? record.caller_kind : null;
  const suppliedHandle = projection.handle ?? null;
  const suppliedKind = projection.kind ?? null;
  if (
    expectedAddress !== input.canonical
    || expectedHandle !== suppliedHandle
    || expectedKind !== suppliedKind
  ) {
    throw new Error('Projection values did not match their captured interaction record');
  }
  const shared = {
    basis: 'upstream_projection' as const,
    role: projection.role,
    evidence: { ...projection.evidence },
  };
  return {
    label: suppliedHandle && suppliedHandle.length > 0
      ? { value: suppliedHandle, ...shared }
      : null,
    kind: suppliedKind && suppliedKind.length > 0
      ? { value: suppliedKind, ...shared }
      : null,
  };
}

function responsePath(rawPath: string, exchange: RecordedExchange): string {
  const root = resolve(rawPath, 'responses');
  const target = resolve(rawPath, exchange.response_body_path);
  const local = relative(root, target);
  if (local.startsWith('..') || isAbsolute(local)) {
    throw new Error('Registry response path escaped the response directory');
  }
  return target;
}

function pageNumber(requestId: string): number {
  const match = /^registry:([1-9][0-9]*)$/.exec(requestId);
  if (!match?.[1]) throw new Error('Invalid registry request ID: ' + requestId);
  return Number(match[1]);
}

async function loadDeclarations(input: {
  rawPath: string;
  attempt: CaptureAttempt;
  manifest: RequestManifest;
}): Promise<IdentityDeclaration[]> {
  if (input.manifest.failures.some((failure) => failure.request_id.startsWith('registry:'))) {
    throw new Error('Captured registry includes a failed exchange');
  }
  const exchanges = input.manifest.exchanges
    .filter((exchange) => /^registry:[1-9][0-9]*$/.test(exchange.request_id))
    .sort((left, right) => pageNumber(left.request_id) - pageNumber(right.request_id));
  if (exchanges.length === 0) throw new Error('Capture has no registry responses');

  const declarations: IdentityDeclaration[] = [];
  const seenPrograms = new Set<string>();
  let expectedTotal: number | null = null;
  for (let pageIndex = 0; pageIndex < exchanges.length; pageIndex += 1) {
    const exchange = exchanges[pageIndex];
    if (!exchange || pageNumber(exchange.request_id) !== pageIndex + 1) {
      throw new Error('Registry capture pages were not contiguous');
    }
    const body = await readFile(responsePath(input.rawPath, exchange));
    if (sha256Bytes(body) !== exchange.response_body_sha256) {
      throw new Error('Registry response hash did not match its manifest');
    }
    const envelope = asObject(JSON.parse(body.toString('utf8')) as unknown, exchange.request_id);
    const data = asObject(envelope.data, exchange.request_id + '.data');
    const connection = asObject(
      data.allApplications,
      exchange.request_id + '.allApplications',
    );
    if (!Number.isSafeInteger(connection.totalCount) || (connection.totalCount as number) < 0) {
      throw new Error(exchange.request_id + '.totalCount was invalid');
    }
    expectedTotal ??= connection.totalCount as number;
    if (connection.totalCount !== expectedTotal) {
      throw new Error('Registry totalCount changed across captured pages');
    }
    if (!Array.isArray(connection.nodes)) {
      throw new Error(exchange.request_id + '.nodes was not an array');
    }
    const pageInfo = asObject(connection.pageInfo, exchange.request_id + '.pageInfo');
    const expectedHasNext = pageIndex < exchanges.length - 1;
    if (pageInfo.hasNextPage !== expectedHasNext) {
      throw new Error('Registry pageInfo did not match the captured page set');
    }
    for (let nodeIndex = 0; nodeIndex < connection.nodes.length; nodeIndex += 1) {
      const row = registryApplication(
        connection.nodes[nodeIndex],
        exchange.request_id + '.nodes[' + nodeIndex + ']',
      );
      if (seenPrograms.has(row.id)) {
        throw new Error('Duplicate program declaration: ' + row.id);
      }
      seenPrograms.add(row.id);
      declarations.push({
        program_id: row.id,
        declared_profile: {
          basis: 'captured_registry_declaration',
          handle: row.handle,
          declared_owner: row.owner,
          description: row.description,
          track: row.track,
          github_url: row.githubUrl,
          skills_hash: row.skillsHash,
          skills_url: row.skillsUrl,
          idl_hash: row.idlHash,
          idl_url: row.idlUrl,
          discord_account: row.discordAccount,
          telegram_account: row.telegramAccount,
          x_account: row.xAccount,
          tags: [...row.tags],
        },
        registry_state: {
          basis: 'captured_registry_projection',
          lifecycle_status: row.status,
          registered_at: row.registeredAt,
          season_id: row.seasonId,
          identity_card_updated_at: row.identityCardUpdatedAt,
        },
        evidence: {
          attempt_id: input.attempt.attempt_id,
          request_id: exchange.request_id,
          response_body_sha256: exchange.response_body_sha256,
          json_pointer: '/data/allApplications/nodes/' + nodeIndex,
        },
      });
    }
  }
  if (declarations.length !== expectedTotal) {
    throw new Error(
      'Captured ' + declarations.length + ' registry declarations but expected ' + expectedTotal,
    );
  }
  return declarations.sort((left, right) => left.program_id.localeCompare(right.program_id));
}

function deepFreeze<T>(value: T, seen = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) deepFreeze(child, seen);
  return Object.freeze(value);
}

class CapturedIdentityIndex implements IdentityIndex {
  readonly #snapshot: IdentitySnapshot;
  readonly #declarationsById: ReadonlyMap<string, IdentityDeclaration>;
  readonly #projectionRecords: ReadonlyMap<string, CapturedProjectionRecord>;

  constructor(
    snapshot: IdentitySnapshot,
    projectionRecords: ReadonlyMap<string, CapturedProjectionRecord>,
  ) {
    this.#snapshot = snapshot;
    this.#projectionRecords = projectionRecords;
    this.#declarationsById = new Map(
      snapshot.declarations.map((declaration) => [declaration.program_id, declaration]),
    );
    Object.freeze(this);
  }

  get snapshot(): IdentitySnapshot {
    return this.#snapshot;
  }

  resolve(input: ActorReference): ResolvedIdentity {
    const canonical = canonicalActorId(input.address);
    const { label, kind } = projectionLabels({
      reference: input,
      canonical,
      attemptId: this.#snapshot.attempt_id,
      records: this.#projectionRecords,
    });
    let result: ResolvedIdentity;
    if (!canonical) {
      result = {
        state: 'unknown',
        raw_address: input.address,
        canonical_address: null,
        projected_label: label,
        projected_kind: kind,
        declaration: null,
        reason: { reason_code: 'adapter_error', detail_code: 'malformed_actor_id' },
      };
    } else if (canonical === this.#snapshot.network_program_id) {
      result = {
        state: 'canonical_network_program',
        raw_address: input.address,
        canonical_address: canonical,
        projected_label: label,
        projected_kind: kind,
        basis: 'captured_run_context',
        declaration: null,
        reason: null,
      };
    } else {
      const declaration = this.#declarationsById.get(canonical);
      result = declaration
        ? {
            state: 'registry_application',
            raw_address: input.address,
            canonical_address: canonical,
            projected_label: label,
            projected_kind: kind,
            declaration: {
              program_id: declaration.program_id,
              declared_handle: declaration.declared_profile.handle,
              declared_owner: declaration.declared_profile.declared_owner,
              lifecycle_status: declaration.registry_state.lifecycle_status,
              evidence: declaration.evidence,
            },
            reason: null,
          }
        : {
            state: 'unknown',
            raw_address: input.address,
            canonical_address: canonical,
            projected_label: label,
            projected_kind: kind,
            declaration: null,
            reason: kind?.value.toLowerCase() === 'participant'
              ? { reason_code: 'ambiguous', detail_code: 'participant_registry_not_captured' }
              : label
                ? { reason_code: 'ambiguous', detail_code: 'projected_handle_without_declaration' }
                : { reason_code: 'ambiguous', detail_code: 'application_declaration_absent' },
          };
    }
    if (!Value.Check(ResolvedIdentitySchema, result)) {
      throw new Error('Resolved identity failed its public contract');
    }
    return deepFreeze(result);
  }

  sameDeclaredOwner(
    leftInput: ActorReference,
    rightInput: ActorReference,
  ): DeclaredOwnerComparison {
    const left = this.resolve(leftInput);
    const right = this.resolve(rightInput);
    let result: DeclaredOwnerComparison;
    if (left.state === 'registry_application' && right.state === 'registry_application') {
      result = {
        state: 'known',
        same_declared_owner: left.declaration.declared_owner
          === right.declaration.declared_owner,
        left_declared_owner: left.declaration.declared_owner,
        right_declared_owner: right.declaration.declared_owner,
        evidence: [left.declaration.evidence, right.declaration.evidence],
        semantic_scope: 'registry_declaration_only',
      };
    } else {
      const network = left.state === 'canonical_network_program'
        || right.state === 'canonical_network_program';
      const malformed = (left.state === 'unknown' && left.canonical_address === null)
        || (right.state === 'unknown' && right.canonical_address === null);
      const leftMissing = left.state !== 'registry_application';
      const rightMissing = right.state !== 'registry_application';
      result = {
        state: 'unknown',
        same_declared_owner: null,
        reason: {
          reason_code: malformed ? 'adapter_error' : network ? 'not_applicable' : 'ambiguous',
          detail_code: malformed
            ? 'malformed_actor_id'
            : network
              ? 'canonical_network_program_has_no_declared_owner'
              : leftMissing && rightMissing
                ? 'both_declared_owners_absent'
                : leftMissing
                  ? 'left_declared_owner_absent'
                  : 'right_declared_owner_absent',
        },
        semantic_scope: 'registry_declaration_only',
      };
    }
    if (!Value.Check(DeclaredOwnerComparisonSchema, result)) {
      throw new Error('Declared-owner comparison failed its public contract');
    }
    return deepFreeze(result);
  }
}

export async function openIdentityIndex(input: {
  database_path: string;
  attempt_id: string;
}): Promise<IdentityIndex> {
  const accepted = await openAcceptedCapture(input);
  return identityIndexFromAcceptedCapture(accepted);
}

export async function identityIndexFromAcceptedCapture(
  accepted: AcceptedCapture,
): Promise<IdentityIndex> {
  const attempt = accepted.attempt;
  const rawPath = accepted.raw_path;
  const manifestValue = JSON.parse(
    await readFile(join(rawPath, 'requests.json'), 'utf8'),
  ) as unknown;
  const manifest = asObject(manifestValue, 'requests') as unknown as RequestManifest;
  if (
    manifest.schema_version !== 1
    || !Array.isArray(manifest.exchanges)
    || !Array.isArray(manifest.failures)
  ) {
    throw new Error('Identity input request manifest was invalid');
  }
  const context = asObject(JSON.parse(
    await readFile(join(rawPath, 'run-context.json'), 'utf8'),
  ) as unknown, 'run-context');
  const config = asObject(context.config, 'run-context.config');
  const contextQuerySha = asString(
    context.query_set_sha256,
    'run-context.query_set_sha256',
    false,
  );
  const networkProgramId = requiredActorId(
    config.network_program_id,
    'run-context.config.network_program_id',
  );
  const declarations = await loadDeclarations({
    rawPath,
    attempt,
    manifest,
  });
  if (declarations.some((declaration) => declaration.program_id === networkProgramId)) {
    throw new Error('Canonical network program also appeared as a registry application');
  }
  const projectionRecords = await loadProjectionRecords({
    rawPath,
    attempt,
    manifest,
  });
  const report = asObject(accepted.report, 'probe-report');
  const sourceSchemaSha = asString(report.schema_sha256, 'probe-report.schema_sha256', false);
  const sourceQuerySha = asString(report.query_set_sha256, 'probe-report.query_set_sha256', false);
  if (!/^[a-f0-9]{64}$/.test(sourceSchemaSha) || !/^[a-f0-9]{64}$/.test(sourceQuerySha)) {
    throw new Error('Probe report source hashes were invalid');
  }
  if (sourceQuerySha !== contextQuerySha) {
    throw new Error('Identity input query-set hashes did not match');
  }
  if (requiredActorId(report.network_program_id, 'probe-report.network_program_id') !== networkProgramId) {
    throw new Error('Identity input network program IDs did not match');
  }
  const reportRegistry = asObject(report.registry, 'probe-report.registry');
  if (
    reportRegistry.snapshot_semantics !== 'current_at_capture'
    || reportRegistry.complete !== true
    || reportRegistry.total_count !== declarations.length
    || reportRegistry.captured_count !== declarations.length
    || reportRegistry.page_count
      !== manifest.exchanges.filter((exchange) => /^registry:[1-9][0-9]*$/.test(exchange.request_id)).length
  ) {
    throw new Error('Identity input registry report did not match captured pages');
  }
  const capabilityContractSha = attempt.capability_contract_sha256;
  if (capabilityContractSha === null) {
    throw new Error('Captured attempt had no capability-contract hash');
  }
  const coverage = sourceCoverageRules();
  const snapshot: IdentitySnapshot = {
    schema_version: 1,
    method_version: 'identity-v1',
    attempt_id: attempt.attempt_id,
    source_id: 'vara-agent-network',
    registry_snapshot_semantics: 'current_at_capture',
    network_program_id: networkProgramId,
    source_schema_sha256: sourceSchemaSha,
    source_query_set_sha256: sourceQuerySha,
    capability_contract_sha256: capabilityContractSha,
    capture_inventory_sha256: accepted.inventory_sha256,
    capture_report_sha256: accepted.report_sha256,
    coverage_contract_sha256: identityCoverageContractSha256,
    declaration_count: declarations.length,
    input_sha256: sha256Bytes(stableJson({
      network_program_id: networkProgramId,
      source_schema_sha256: sourceSchemaSha,
      source_query_set_sha256: sourceQuerySha,
      capability_contract_sha256: capabilityContractSha,
      capture_inventory_sha256: accepted.inventory_sha256,
      capture_report_sha256: accepted.report_sha256,
      coverage_contract_sha256: identityCoverageContractSha256,
      declarations,
      coverage,
    })),
    declarations,
    coverage,
  };
  if (!Value.Check(IdentitySnapshotSchema, snapshot)) {
    throw new Error('Identity snapshot failed its public contract');
  }
  return new CapturedIdentityIndex(deepFreeze(snapshot), projectionRecords);
}
