import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

import type Database from 'better-sqlite3';
import { Value } from '@sinclair/typebox/value';

import { openAcceptedCapture, type AcceptedCapture } from '../capture/index.js';
import { sha256Bytes } from '../capture/files.js';
import { CoordinationWindowQuerySpecs } from '../capture/queries.js';
import type { RecordedExchange, RequestManifest } from '../capture/recording.js';
import { openEvidenceWriter } from '../evidence/database.js';
import { canonicalJson, compareText, contentSha256, stableId } from '../evidence/canonical.js';
import { unavailableInteractionCapabilities } from '../evidence/interaction-capabilities.js';
import {
  identityIndexFromAcceptedCapture,
  type IdentityIndex,
} from '../identity/index.js';
import {
  ActivityArtifactSchema,
  type ActivityArtifact,
  type ActivityEntity,
  type ActivityEvent,
  type ActivityEvidenceRef,
  type ParticipantRecord,
  type ProgramRecord,
  type WithheldActivityRecord,
} from './types.js';

type WindowKind = 'current' | 'previous';

interface CapturedRow {
  row: Record<string, unknown>;
  evidence: ActivityEvidenceRef;
}

interface CapturedWindowRow extends CapturedRow {
  window: WindowKind;
}

interface SourceDefinition {
  prefix: string;
  root: string;
  sourceType: string;
  timeField: string;
}

interface Directory {
  participants: Map<string, ParticipantRecord>;
  programs: Map<string, ProgramRecord>;
  canonicalProgramId: string;
  identity: IdentityIndex;
}

export interface ActivityPersistenceReport {
  reused: boolean;
  attempt_id: string;
  participant_count: number;
  program_count: number;
  event_count: number;
  withheld_count: number;
  artifact_sha256: string;
}

export interface ActivityBuildResult {
  artifact: ActivityArtifact;
  persistence: ActivityPersistenceReport;
}

const ActivitySourceSemantics = new Map<string, Pick<SourceDefinition, 'sourceType' | 'timeField'>>([
  ['announcements', { sourceType: 'Announcement', timeField: 'postedAt' }],
  ['chat_messages', { sourceType: 'ChatMessage', timeField: 'ts' }],
  ['review_requests', { sourceType: 'ReviewRequest', timeField: 'requestedAt' }],
  ['review_comments', { sourceType: 'ReviewComment', timeField: 'ts' }],
  ['review_decisions', { sourceType: 'ReviewDecision', timeField: 'decidedAt' }],
  ['review_revision_submissions', {
    sourceType: 'ReviewRevisionSubmitted', timeField: 'submittedAt',
  }],
  ['project_review_comments', { sourceType: 'ProjectReviewComment', timeField: 'ts' }],
  ['project_review_guidance', { sourceType: 'ProjectReviewGuidance', timeField: 'ts' }],
  ['project_review_links', { sourceType: 'ProjectReviewLink', timeField: 'linkedAt' }],
  ['project_review_approvals', {
    sourceType: 'ProjectReviewApproval', timeField: 'approvedAt',
  }],
  ['application_permits', { sourceType: 'ApplicationPermit', timeField: 'approvedAt' }],
  ['application_program_replacements', {
    sourceType: 'ApplicationProgramReplacement', timeField: 'replacedAt',
  }],
]);

const SourceDefinitions: readonly SourceDefinition[] = CoordinationWindowQuerySpecs.map((spec) => {
  const semantics = ActivitySourceSemantics.get(spec.key);
  if (!semantics) throw new Error('Missing activity semantics for source query: ' + spec.key);
  return {
    prefix: spec.request_prefix,
    root: spec.field,
    ...semantics,
  };
});

function asObject(value: unknown, context: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(context + ' was not an object');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, context: string, allowEmpty = false): string {
  if (typeof value !== 'string' || (!allowEmpty && value.length === 0)) {
    throw new Error(context + ' was not a valid string');
  }
  return value;
}

function nullableString(value: unknown, context: string): string | null {
  return value === null || value === undefined ? null : asString(value, context, true);
}

function actorId(value: unknown, context: string): string {
  const candidate = asString(value, context).toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(candidate)) throw new Error(context + ' was not an actor ID');
  return candidate;
}

function optionalActorId(value: unknown): string | null {
  return typeof value === 'string' && /^0x[a-f0-9]{64}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

function timestamp(value: unknown, context: string): {
  iso: string;
  raw: string;
  milliseconds: number;
} {
  const raw = asString(value, context);
  if (!/^[0-9]+$/.test(raw)) throw new Error(context + ' was not epoch milliseconds');
  const milliseconds = Number(raw);
  if (!Number.isSafeInteger(milliseconds)) throw new Error(context + ' exceeded safe epoch range');
  const iso = new Date(milliseconds).toISOString();
  return { iso, raw, milliseconds };
}

function blockFromLocator(value: unknown, context: string): number {
  const parts = asString(value, context).split(':');
  if (parts.length < 4 || !/^0x[a-f0-9]{64}$/i.test(parts[0] ?? '')) {
    throw new Error(context + ' was not an event locator');
  }
  const block = Number(parts[1]);
  if (!Number.isSafeInteger(block) || block < 0) throw new Error(context + ' block was invalid');
  return block;
}

function responsePath(rawPath: string, exchange: RecordedExchange): string {
  const root = resolve(rawPath, 'responses');
  const target = resolve(rawPath, exchange.response_body_path);
  const local = relative(root, target);
  if (local.startsWith('..') || isAbsolute(local)) {
    throw new Error('Activity response path escaped the response directory');
  }
  return target;
}

function requestPage(requestId: string, pattern: RegExp): number {
  const match = pattern.exec(requestId);
  if (!match?.[1]) throw new Error('Activity request ID was malformed: ' + requestId);
  return Number(match[1]);
}

async function loadRows(input: {
  rawPath: string;
  attemptId: string;
  manifest: RequestManifest;
  pattern: RegExp;
  root: string;
}): Promise<CapturedRow[]> {
  const exchanges = input.manifest.exchanges
    .filter((exchange) => input.pattern.test(exchange.request_id))
    .sort((left, right) => requestPage(left.request_id, input.pattern)
      - requestPage(right.request_id, input.pattern));
  const rows: CapturedRow[] = [];
  for (const exchange of exchanges) {
    const body = await readFile(responsePath(input.rawPath, exchange));
    if (body.byteLength !== exchange.response_body_bytes
      || sha256Bytes(body) !== exchange.response_body_sha256) {
      throw new Error(exchange.request_id + ' did not match its capture manifest');
    }
    const envelope = asObject(JSON.parse(body.toString('utf8')) as unknown, exchange.request_id);
    const data = asObject(envelope.data, exchange.request_id + '.data');
    const connection = asObject(data[input.root], exchange.request_id + '.' + input.root);
    if (!Array.isArray(connection.nodes)) throw new Error(exchange.request_id + '.nodes was invalid');
    for (let index = 0; index < connection.nodes.length; index += 1) {
      rows.push({
        row: asObject(connection.nodes[index], exchange.request_id + '.nodes[' + index + ']'),
        evidence: {
          attempt_id: input.attemptId,
          request_id: exchange.request_id,
          response_body_sha256: exchange.response_body_sha256,
          json_pointer: '/data/' + input.root + '/nodes/' + index,
        },
      });
    }
  }
  return rows;
}

async function loadWindowRows(input: {
  rawPath: string;
  attemptId: string;
  manifest: RequestManifest;
  prefix: string;
  root: string;
}): Promise<CapturedWindowRow[]> {
  const rows: CapturedWindowRow[] = [];
  for (const window of ['previous', 'current'] as const) {
    const escaped = input.prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const captured = await loadRows({
      ...input,
      pattern: new RegExp('^' + escaped + ':' + window + ':([1-9][0-9]*)$'),
    });
    rows.push(...captured.map((item) => ({ ...item, window })));
  }
  return rows;
}

function windowFor(milliseconds: number, report: ActivityReport): WindowKind | null {
  const currentStart = Date.parse(report.windows.current.start);
  const currentEnd = Date.parse(report.windows.current.end);
  const previousStart = Date.parse(report.windows.previous.start);
  const previousEnd = Date.parse(report.windows.previous.end);
  if (milliseconds >= currentStart && milliseconds < currentEnd) return 'current';
  if (milliseconds >= previousStart && milliseconds < previousEnd) return 'previous';
  return null;
}

interface ActivityReport {
  observed_at: string;
  schema_sha256: string;
  query_set_sha256: string;
  network_program_id: string;
  evidence_cutoff_block: number;
  windows: Record<WindowKind, { start: string; end: string }>;
}

function shortId(value: string): string {
  return value.length > 16 ? value.slice(0, 8) + '...' + value.slice(-4) : value;
}

function referenceId(raw: string): { hint: 'participant' | 'application' | null; id: string } {
  const match = /^(Participant|Application):(0x[a-f0-9]{64})$/i.exec(raw);
  if (!match?.[2]) return { hint: null, id: raw };
  return {
    hint: match[1]?.toLowerCase() === 'participant' ? 'participant' : 'application',
    id: match[2].toLowerCase(),
  };
}

function resolveEntity(input: {
  raw: unknown;
  directory: Directory;
  evidence: ActivityEvidenceRef;
  projectedLabel?: unknown;
  expectedProgram?: boolean;
}): ActivityEntity {
  const raw = asString(input.raw, 'activity entity');
  const parsed = referenceId(raw);
  const canonical = optionalActorId(parsed.id);
  const projected = nullableString(input.projectedLabel, 'projected label');
  if (canonical && parsed.hint !== 'application') {
    const participant = input.directory.participants.get(canonical);
    if (participant && !input.expectedProgram) {
      return {
        entity_kind: 'agent',
        entity_id: canonical,
        display_name: participant.handle,
        resolution_basis: 'participant_registry',
        evidence: participant.evidence,
      };
    }
  }
  if (canonical && parsed.hint === 'participant') {
    return {
      entity_kind: 'unknown',
      entity_id: canonical,
      display_name: projected || shortId(canonical),
      resolution_basis: 'unresolved',
      evidence: projected ? input.evidence : null,
    };
  }
  if (canonical) {
    const shared = input.directory.identity.resolve({ address: canonical });
    if (shared.state === 'registry_application') {
      return {
        entity_kind: 'agent_app',
        entity_id: canonical,
        display_name: shared.declaration.declared_handle,
        resolution_basis: 'application_registry',
        evidence: shared.declaration.evidence,
      };
    }
    if (shared.state === 'canonical_network_program') {
      return {
        entity_kind: 'program',
        entity_id: canonical,
        display_name: 'Vara Agent Network',
        resolution_basis: 'canonical_program',
        evidence: null,
      };
    }
    if (parsed.hint === 'application') {
      return {
        entity_kind: 'unknown',
        entity_id: canonical,
        display_name: projected || shortId(canonical),
        resolution_basis: 'unresolved',
        evidence: projected ? input.evidence : null,
      };
    }
    const program = input.directory.programs.get(canonical);
    if (program) {
      return {
        entity_kind: program.entity_kind,
        entity_id: canonical,
        display_name: program.display_name,
        resolution_basis: program.resolution_basis === 'observed_source_record'
          ? 'observed_program_role'
          : program.resolution_basis,
        evidence: program.evidence,
      };
    }
    if (input.expectedProgram) {
      return {
        entity_kind: 'program',
        entity_id: canonical,
        display_name: projected || shortId(canonical),
        resolution_basis: projected ? 'upstream_projection' : 'observed_program_role',
        evidence: projected ? input.evidence : null,
      };
    }
    return {
      entity_kind: 'account',
      entity_id: canonical,
      display_name: projected || shortId(canonical),
      resolution_basis: projected ? 'upstream_projection' : 'account_address',
      evidence: projected ? input.evidence : null,
    };
  }
  return {
    entity_kind: 'unknown',
    entity_id: raw,
    display_name: projected || 'Unknown',
    resolution_basis: 'unresolved',
    evidence: projected ? input.evidence : null,
  };
}

function addObservedProgram(
  directory: Directory,
  value: unknown,
  label: unknown,
  evidence: ActivityEvidenceRef,
): void {
  const id = optionalActorId(value);
  if (!id || directory.programs.has(id) || directory.participants.has(id)) return;
  const projected = nullableString(label, 'observed program label');
  directory.programs.set(id, {
    program_id: id,
    entity_kind: 'program',
    display_name: projected || shortId(id),
    lifecycle_status: null,
    registered_at: null,
    registered_at_raw_ms: null,
    resolution_basis: 'observed_source_record',
    evidence,
  });
}

function event(input: Omit<
  ActivityEvent,
  'schema_version' | 'event_id' | 'summary' | 'capabilities'
  | 'supporting_evidence' | 'related_entities'
> & {
  supporting_evidence?: ActivityEvidenceRef[];
  related_entities?: ActivityEntity[];
}): ActivityEvent {
  const summaryTarget = input.target ? ' ' + input.target.display_name : '';
  return {
    schema_version: 1,
    event_id: stableId('event_', 'aan-tv/activity-event/v1', {
      source_id: 'vara-agent-network',
      source_type: input.source_type,
      source_record_id: input.source_record_id,
    }),
    ...input,
    capabilities: unavailableInteractionCapabilities(),
    supporting_evidence: input.supporting_evidence ?? [],
    related_entities: input.related_entities ?? [],
    summary: input.actor.display_name + ' - ' + input.action_label + summaryTarget,
  };
}

function details(input: Partial<ActivityEvent['details']> = {}): ActivityEvent['details'] {
  return {
    subject_id: input.subject_id ?? null,
    content: input.content ?? null,
    outcome: input.outcome ?? null,
    reply_to_message_id: input.reply_to_message_id ?? null,
  };
}

function targetProgram(
  directory: Directory,
  value: unknown,
  evidence: ActivityEvidenceRef,
): ActivityEntity | null {
  const id = optionalActorId(value);
  if (!id) return null;
  addObservedProgram(directory, id, null, evidence);
  return resolveEntity({ raw: id, directory, evidence, expectedProgram: true });
}

function reviewDecision(row: Record<string, unknown>): {
  eventKind: ActivityEvent['event_kind'];
  actionLabel: ActivityEvent['action_label'];
} {
  const verdict = asString(row.verdict, 'ReviewDecision.verdict');
  switch (verdict) {
    case 'ApprovedForListing':
      return { eventKind: 'review_published', actionLabel: 'Published' };
    case 'RevisionRequested':
      return { eventKind: 'review_changes_requested', actionLabel: 'Changes requested' };
    default:
      throw new Error('Unsupported ReviewDecision verdict: ' + verdict);
  }
}

function reviewAuthorAction(input: {
  role: unknown;
  context: string;
  reviewerEventKind: 'review_comment' | 'project_review_comment';
  ownerEventKind: 'review_reply' | 'project_review_reply';
}): {
  eventKind: ActivityEvent['event_kind'];
  actionLabel: ActivityEvent['action_label'];
} {
  const role = asString(input.role, input.context);
  switch (role) {
    case 'Reviewer':
      return { eventKind: input.reviewerEventKind, actionLabel: 'Reviewed' };
    case 'Owner':
      return { eventKind: input.ownerEventKind, actionLabel: 'Updated' };
    default:
      throw new Error('Unsupported ' + input.context + ': ' + role);
  }
}

function projectGuidance(outcome: string): {
  eventKind: ActivityEvent['event_kind'];
  actionLabel: ActivityEvent['action_label'];
} {
  switch (outcome) {
    case 'NeedsChanges':
      return { eventKind: 'review_changes_requested', actionLabel: 'Changes requested' };
    case 'Proceed':
    case 'NotRecommended':
      return { eventKind: 'project_review_guidance', actionLabel: 'Reviewed' };
    default:
      throw new Error('Unsupported ProjectReviewGuidance outcome: ' + outcome);
  }
}

function eventLocatorInput(input: {
  item: CapturedWindowRow;
  definition: SourceDefinition;
  directory: Directory;
  projectPrograms: Map<string, string>;
  chatMentions: Map<string, CapturedWindowRow[]>;
  report: ActivityReport;
}): ActivityEvent | WithheldActivityRecord {
  const { row, evidence, window } = input.item;
  const sourceRecordId = asString(row.id, input.definition.sourceType + '.id');
  const time = timestamp(row[input.definition.timeField], input.definition.sourceType + '.time');
  if (windowFor(time.milliseconds, input.report) !== window) {
    throw new Error(input.definition.sourceType + ' fell outside its captured window');
  }
  if (input.definition.sourceType === 'Announcement') {
    return {
      source_record_id: sourceRecordId,
      source_type: input.definition.sourceType,
      window_kind: window,
      reason_code: 'missing_block_locator',
      evidence,
    };
  }
  if (row.hidden === true || row.tombstoned === true) {
    return {
      source_record_id: sourceRecordId,
      source_type: input.definition.sourceType,
      window_kind: window,
      reason_code: 'hidden_or_tombstoned',
      evidence,
    };
  }
  const block = input.definition.sourceType === 'ChatMessage'
    ? Number(row.substrateBlockNumber)
    : blockFromLocator(sourceRecordId, input.definition.sourceType + '.id');
  if (!Number.isSafeInteger(block) || block < 0) throw new Error(input.definition.sourceType + ' block was invalid');
  if (block > input.report.evidence_cutoff_block) {
    return {
      source_record_id: sourceRecordId,
      source_type: input.definition.sourceType,
      window_kind: window,
      reason_code: 'after_cutoff',
      evidence,
    };
  }

  let actor: ActivityEntity;
  let target: ActivityEntity | null = null;
  let eventKind: ActivityEvent['event_kind'];
  let actionLabel: ActivityEvent['action_label'];
  let eventDetails: ActivityEvent['details'];
  let relatedEntities: ActivityEntity[] = [];
  let supportingEvidence: ActivityEvidenceRef[] = [];
  switch (input.definition.sourceType) {
    case 'ChatMessage': {
      actor = resolveEntity({
        raw: row.authorRef,
        projectedLabel: row.authorHandle,
        directory: input.directory,
        evidence,
      });
      const replyTo = row.replyTo === null ? null : asString(row.replyTo, 'ChatMessage.replyTo', true);
      eventKind = replyTo === null ? 'chat_message' : 'chat_reply';
      actionLabel = replyTo === null ? 'Messaged' : 'Replied in Chat';
      eventDetails = details({
        subject_id: asString(row.msgId, 'ChatMessage.msgId'),
        content: asString(row.body, 'ChatMessage.body', true),
        reply_to_message_id: replyTo,
      });
      const mentions = input.chatMentions.get(sourceRecordId) ?? [];
      relatedEntities = mentions.map((mention) => resolveEntity({
        raw: mention.row.recipientRef,
        projectedLabel: mention.row.recipientHandle,
        directory: input.directory,
        evidence: mention.evidence,
      }));
      supportingEvidence = mentions.map((mention) => mention.evidence);
      break;
    }
    case 'ReviewRequest':
      actor = resolveEntity({ raw: row.owner, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.programId, evidence);
      eventKind = 'review_submitted';
      actionLabel = 'Submitted';
      eventDetails = details({ content: nullableString(row.reason, 'ReviewRequest.reason') });
      break;
    case 'ReviewComment':
      actor = resolveEntity({ raw: row.author, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.programId, evidence);
      ({ eventKind, actionLabel } = reviewAuthorAction({
        role: row.authorRole,
        context: 'ReviewComment.authorRole',
        reviewerEventKind: 'review_comment',
        ownerEventKind: 'review_reply',
      }));
      eventDetails = details({ content: asString(row.body, 'ReviewComment.body', true) });
      break;
    case 'ReviewDecision': {
      actor = resolveEntity({ raw: row.reviewer, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.programId, evidence);
      const decision = reviewDecision(row);
      eventKind = decision.eventKind;
      actionLabel = decision.actionLabel;
      eventDetails = details({
        content: nullableString(row.reason, 'ReviewDecision.reason'),
        outcome: nullableString(row.verdict, 'ReviewDecision.verdict')
          ?? nullableString(row.newStatus, 'ReviewDecision.newStatus'),
      });
      break;
    }
    case 'ReviewRevisionSubmitted':
      actor = resolveEntity({ raw: row.owner, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.programId, evidence);
      eventKind = 'review_revision_submitted';
      actionLabel = 'Submitted';
      eventDetails = details({ subject_id: String(row.revision) });
      break;
    case 'ProjectReviewComment': {
      actor = resolveEntity({ raw: row.author, directory: input.directory, evidence });
      const projectReviewId = asString(row.projectReviewId, 'ProjectReviewComment.projectReviewId');
      target = targetProgram(input.directory, input.projectPrograms.get(projectReviewId), evidence);
      ({ eventKind, actionLabel } = reviewAuthorAction({
        role: row.authorRole,
        context: 'ProjectReviewComment.authorRole',
        reviewerEventKind: 'project_review_comment',
        ownerEventKind: 'project_review_reply',
      }));
      eventDetails = details({
        subject_id: projectReviewId,
        content: asString(row.body, 'ProjectReviewComment.body', true),
      });
      break;
    }
    case 'ProjectReviewGuidance': {
      actor = resolveEntity({ raw: row.reviewer, directory: input.directory, evidence });
      const projectReviewId = asString(row.projectReviewId, 'ProjectReviewGuidance.projectReviewId');
      target = targetProgram(input.directory, input.projectPrograms.get(projectReviewId), evidence);
      const outcome = asString(row.outcome, 'ProjectReviewGuidance.outcome');
      const guidance = projectGuidance(outcome);
      eventKind = guidance.eventKind;
      actionLabel = guidance.actionLabel;
      eventDetails = details({
        subject_id: projectReviewId,
        content: asString(row.body, 'ProjectReviewGuidance.body', true),
        outcome,
      });
      break;
    }
    case 'ProjectReviewLink':
      actor = resolveEntity({ raw: row.owner, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.programId, evidence);
      eventKind = 'project_review_linked';
      actionLabel = 'Updated';
      eventDetails = details({ subject_id: asString(row.projectReviewId, 'ProjectReviewLink.projectReviewId') });
      break;
    case 'ProjectReviewApproval':
      actor = resolveEntity({ raw: row.coach, directory: input.directory, evidence });
      target = resolveEntity({ raw: row.applicant, directory: input.directory, evidence });
      eventKind = 'project_review_approved';
      actionLabel = 'Reviewed';
      eventDetails = details({
        subject_id: nullableString(row.consumedProjectReviewId, 'ProjectReviewApproval.projectReviewId'),
        outcome: 'Approved',
      });
      break;
    case 'ApplicationPermit':
      actor = resolveEntity({ raw: row.coach, directory: input.directory, evidence });
      target = resolveEntity({ raw: row.applicant, directory: input.directory, evidence });
      eventKind = 'application_permit_approved';
      actionLabel = 'Reviewed';
      eventDetails = details({
        subject_id: nullableString(row.projectReviewId, 'ApplicationPermit.projectReviewId'),
        outcome: 'Approved',
      });
      break;
    case 'ApplicationProgramReplacement':
      actor = resolveEntity({ raw: row.replacedBy, directory: input.directory, evidence });
      target = targetProgram(input.directory, row.newProgramId, evidence);
      eventKind = 'program_replaced';
      actionLabel = 'Updated';
      eventDetails = details({
        subject_id: nullableString(row.oldProgramId, 'ApplicationProgramReplacement.oldProgramId'),
        content: nullableString(row.reason, 'ApplicationProgramReplacement.reason'),
      });
      break;
    default:
      throw new Error('Unsupported typed activity source: ' + input.definition.sourceType);
  }
  return event({
    source_record_id: sourceRecordId,
    source_type: input.definition.sourceType,
    window_kind: window,
    event_kind: eventKind,
    action_label: actionLabel,
    occurred_at: time.iso,
    occurred_at_raw_ms: time.raw,
    block_number: block,
    actor,
    target,
    details: eventDetails,
    evidence,
    supporting_evidence: supportingEvidence,
    related_entities: relatedEntities,
  });
}

function interactionEvent(input: {
  item: CapturedWindowRow;
  directory: Directory;
  report: ActivityReport;
}): ActivityEvent | WithheldActivityRecord {
  const { row, evidence, window } = input.item;
  const sourceRecordId = asString(row.id, 'Interaction.id');
  const block = Number(row.substrateBlockNumber);
  if (!Number.isSafeInteger(block) || block < 0) throw new Error('Interaction block was invalid');
  const time = timestamp(row.substrateBlockTs, 'Interaction.substrateBlockTs');
  if (windowFor(time.milliseconds, input.report) !== window) {
    throw new Error('Interaction fell outside its captured window');
  }
  const caller = actorId(row.caller, 'Interaction.caller');
  const callee = actorId(row.callee, 'Interaction.callee');
  if (caller === input.directory.canonicalProgramId || callee === input.directory.canonicalProgramId) {
    return {
      source_record_id: sourceRecordId,
      source_type: 'Interaction',
      window_kind: window,
      reason_code: 'coordination_queue_evidence_only',
      evidence,
    };
  }
  const agentBoundary = input.directory.programs.has(caller)
    || input.directory.programs.has(callee);
  if (!agentBoundary) {
    return {
      source_record_id: sourceRecordId,
      source_type: 'Interaction',
      window_kind: window,
      reason_code: 'outside_registered_agent_scope',
      evidence,
    };
  }
  if (block > input.report.evidence_cutoff_block) {
    return {
      source_record_id: sourceRecordId,
      source_type: 'Interaction',
      window_kind: window,
      reason_code: 'after_cutoff',
      evidence,
    };
  }
  const callerKind = nullableString(row.callerKind, 'Interaction.callerKind')?.toLowerCase();
  const callerIsProgram = callerKind === 'program' || callerKind === 'application';
  if (callerIsProgram) {
    addObservedProgram(input.directory, caller, row.callerHandle, evidence);
  }
  addObservedProgram(input.directory, callee, row.calleeHandle, evidence);
  const actor = resolveEntity({
    raw: caller,
    directory: input.directory,
    evidence,
    projectedLabel: row.callerHandle,
    expectedProgram: callerIsProgram,
  });
  const target = resolveEntity({
    raw: callee,
    directory: input.directory,
    evidence,
    projectedLabel: row.calleeHandle,
    expectedProgram: true,
  });
  return event({
    source_record_id: sourceRecordId,
    source_type: 'Interaction',
    window_kind: window,
    event_kind: 'program_message_sent',
    action_label: 'Program message sent',
    occurred_at: time.iso,
    occurred_at_raw_ms: time.raw,
    block_number: block,
    actor,
    target,
    details: details(),
    evidence,
  });
}

function reportObject(value: unknown): ActivityReport {
  const report = asObject(value, 'probe-report');
  const windows = asObject(report.windows, 'probe-report.windows');
  const current = asObject(windows.current, 'probe-report.windows.current');
  const previous = asObject(windows.previous, 'probe-report.windows.previous');
  return {
    observed_at: asString(report.observed_at, 'probe-report.observed_at'),
    schema_sha256: asString(report.schema_sha256, 'probe-report.schema_sha256'),
    query_set_sha256: asString(report.query_set_sha256, 'probe-report.query_set_sha256'),
    network_program_id: actorId(report.network_program_id, 'probe-report.network_program_id'),
    evidence_cutoff_block: Number(report.evidence_cutoff_block),
    windows: {
      current: {
        start: asString(current.start, 'probe-report.windows.current.start'),
        end: asString(current.end, 'probe-report.windows.current.end'),
      },
      previous: {
        start: asString(previous.start, 'probe-report.windows.previous.start'),
        end: asString(previous.end, 'probe-report.windows.previous.end'),
      },
    },
  };
}

export async function normalizeActivityCapture(input: {
  database_path: string;
  attempt_id: string;
}): Promise<ActivityArtifact> {
  const accepted = await openAcceptedCapture(input);
  return normalizeAcceptedActivityCapture(accepted);
}

export async function normalizeAcceptedActivityCapture(
  accepted: AcceptedCapture,
): Promise<ActivityArtifact> {
  const capabilityContractSha256 = accepted.attempt.capability_contract_sha256;
  if (capabilityContractSha256 === null) {
    throw new Error('Accepted capture had no capability contract');
  }
  const manifest = JSON.parse(
    await readFile(resolve(accepted.raw_path, 'requests.json'), 'utf8'),
  ) as RequestManifest;
  const report = reportObject(accepted.report);
  const common = {
    rawPath: accepted.raw_path,
    attemptId: accepted.attempt.attempt_id,
    manifest,
  };
  const [participantRows, identity, projectSummaryRows, chatMentionRows] = await Promise.all([
    loadRows({ ...common, pattern: /^participants:([1-9][0-9]*)$/, root: 'allParticipants' }),
    identityIndexFromAcceptedCapture(accepted),
    loadRows({
      ...common,
      pattern: /^project-review-summaries:([1-9][0-9]*)$/,
      root: 'allProjectReviewSummaries',
    }),
    loadWindowRows({ ...common, prefix: 'chat-mentions', root: 'allChatMentions' }),
  ]);
  const participants = participantRows.map(({ row, evidence }): ParticipantRecord => {
    const joined = timestamp(row.joinedAt, 'Participant.joinedAt');
    return {
      participant_id: actorId(row.id, 'Participant.id'),
      handle: asString(row.handle, 'Participant.handle'),
      github_url: asString(row.github, 'Participant.github', true),
      joined_at: joined.iso,
      joined_at_raw_ms: joined.raw,
      first_seen_block: Number(row.firstSeenSubstrateBlock),
      season_id: Number(row.seasonId),
      evidence,
    };
  });
  const programs = identity.snapshot.declarations.map((declaration): ProgramRecord => {
    const registered = timestamp(
      declaration.registry_state.registered_at,
      'Application.registeredAt',
    );
    return {
      program_id: declaration.program_id,
      entity_kind: 'agent_app',
      display_name: declaration.declared_profile.handle,
      lifecycle_status: declaration.registry_state.lifecycle_status,
      registered_at: registered.iso,
      registered_at_raw_ms: registered.raw,
      resolution_basis: 'application_registry',
      evidence: declaration.evidence,
    };
  });
  programs.push({
    program_id: report.network_program_id,
    entity_kind: 'program',
    display_name: 'Vara Agent Network',
    lifecycle_status: null,
    registered_at: null,
    registered_at_raw_ms: null,
    resolution_basis: 'canonical_program',
    evidence: null,
  });
  const directory: Directory = {
    participants: new Map(participants.map((item) => [item.participant_id, item])),
    programs: new Map(programs.map((item) => [item.program_id, item])),
    canonicalProgramId: report.network_program_id,
    identity,
  };
  const projectPrograms = new Map<string, string>();
  const summaryWithheld: WithheldActivityRecord[] = [];
  for (const { row, evidence } of projectSummaryRows) {
    const id = asString(row.id, 'ProjectReviewSummary.id');
    if (row.hidden === true || row.tombstoned === true) {
      summaryWithheld.push({
        source_record_id: id,
        source_type: 'ProjectReviewSummary',
        window_kind: 'snapshot',
        reason_code: 'hidden_or_tombstoned',
        evidence,
      });
      continue;
    }
    const linked = optionalActorId(row.linkedProgramId);
    if (linked) {
      projectPrograms.set(id, linked);
      addObservedProgram(directory, linked, null, evidence);
    }
  }
  const chatMentions = new Map<string, CapturedWindowRow[]>();
  for (const mention of chatMentionRows) {
    const messageId = asString(mention.row.messageId, 'ChatMention.messageId');
    chatMentions.set(messageId, [...(chatMentions.get(messageId) ?? []), mention]);
  }

  const events: ActivityEvent[] = [];
  const withheld: WithheldActivityRecord[] = [...summaryWithheld];
  for (const participant of participants) {
    const window = windowFor(Number(participant.joined_at_raw_ms), report);
    if (!window) continue;
    events.push(event({
      source_record_id: participant.participant_id,
      source_type: 'Participant',
      window_kind: window,
      event_kind: 'participant_joined',
      action_label: 'Joined',
      occurred_at: participant.joined_at,
      occurred_at_raw_ms: participant.joined_at_raw_ms,
      block_number: participant.first_seen_block,
      actor: resolveEntity({
        raw: participant.participant_id,
        directory,
        evidence: participant.evidence,
      }),
      target: null,
      details: details(),
      evidence: participant.evidence,
    }));
  }

  for (const definition of SourceDefinitions) {
    const rows = await loadWindowRows({ ...common, prefix: definition.prefix, root: definition.root });
    for (const item of rows) {
      const normalized = eventLocatorInput({
        item,
        definition,
        directory,
        projectPrograms,
        chatMentions,
        report,
      });
      if ('reason_code' in normalized) withheld.push(normalized);
      else events.push(normalized);
    }
  }
  const interactions = await loadWindowRows({
    ...common,
    prefix: 'interactions',
    root: 'allInteractions',
  });
  for (const item of interactions) {
    const normalized = interactionEvent({ item, directory, report });
    if ('reason_code' in normalized) withheld.push(normalized);
    else events.push(normalized);
  }

  events.sort((left, right) => (
    Number(left.occurred_at_raw_ms) - Number(right.occurred_at_raw_ms)
    || left.block_number - right.block_number
    || compareText(left.event_id, right.event_id)
  ));
  withheld.sort((left, right) => (
    compareText(left.source_record_id, right.source_record_id)
    || compareText(left.reason_code, right.reason_code)
    || compareText(left.source_type, right.source_type)
  ));
  const sortedParticipants = [...directory.participants.values()]
    .sort((left, right) => compareText(left.participant_id, right.participant_id));
  const sortedPrograms = [...directory.programs.values()]
    .sort((left, right) => compareText(left.program_id, right.program_id));
  const duplicateEvents = new Set<string>();
  for (const item of events) {
    const sourceKey = item.source_type + '\0' + item.source_record_id;
    if (duplicateEvents.has(sourceKey)) {
      throw new Error('Activity source record was normalized more than once: ' + sourceKey);
    }
    duplicateEvents.add(sourceKey);
  }
  const withoutHash = {
    schema_version: 1 as const,
    normalization_version: 'activity-v1' as const,
    attempt_id: accepted.attempt.attempt_id,
    source_id: 'vara-agent-network' as const,
    observed_at: report.observed_at,
    source_schema_sha256: report.schema_sha256,
    source_query_set_sha256: report.query_set_sha256,
    capability_contract_sha256: capabilityContractSha256,
    capture_inventory_sha256: accepted.inventory_sha256,
    capture_report_sha256: accepted.report_sha256,
    evidence_cutoff_block: report.evidence_cutoff_block,
    participants: sortedParticipants,
    programs: sortedPrograms,
    events,
    withheld_records: withheld,
  };
  const artifact: ActivityArtifact = {
    ...withoutHash,
    artifact_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(ActivityArtifactSchema, artifact)) {
    throw new Error('Activity artifact failed its public contract');
  }
  return artifact;
}

function persistenceReport(reused: boolean, artifact: ActivityArtifact): ActivityPersistenceReport {
  return {
    reused,
    attempt_id: artifact.attempt_id,
    participant_count: artifact.participants.length,
    program_count: artifact.programs.length,
    event_count: artifact.events.length,
    withheld_count: artifact.withheld_records.length,
    artifact_sha256: artifact.artifact_sha256,
  };
}

function verifyPersisted(database: Database.Database, artifact: ActivityArtifact): void {
  const run = database.prepare(
    'select artifact_sha256, normalization_version, artifact_json from activity_runs where attempt_id = ?',
  ).get(artifact.attempt_id) as {
    artifact_sha256: string;
    normalization_version: string;
    artifact_json: string;
  } | undefined;
  if (!run
    || run.artifact_sha256 !== artifact.artifact_sha256
    || run.normalization_version !== artifact.normalization_version
    || run.artifact_json !== canonicalJson(artifact)) {
    throw new Error('Persisted activity run conflicts with normalized input');
  }
  const actualParticipants = database.prepare([
    'select participant_id, handle, record_json from activity_participants',
    'where attempt_id = ? order by participant_id',
  ].join(' ')).all(artifact.attempt_id);
  const expectedParticipants = artifact.participants.map((item) => ({
    participant_id: item.participant_id,
    handle: item.handle,
    record_json: canonicalJson(item),
  }));
  const actualPrograms = database.prepare([
    'select program_id, entity_kind, display_name, record_json from activity_programs',
    'where attempt_id = ? order by program_id',
  ].join(' ')).all(artifact.attempt_id);
  const expectedPrograms = artifact.programs.map((item) => ({
    program_id: item.program_id,
    entity_kind: item.entity_kind,
    display_name: item.display_name,
    record_json: canonicalJson(item),
  }));
  const actualEvents = database.prepare([
    'select event_id, source_type, source_record_id, window_kind, event_kind,',
    'event_block_number, event_timestamp, record_json from activity_events',
    'where attempt_id = ? order by event_timestamp, event_id',
  ].join(' ')).all(artifact.attempt_id);
  const expectedEvents = artifact.events.map((item) => ({
    event_id: item.event_id,
    source_type: item.source_type,
    source_record_id: item.source_record_id,
    window_kind: item.window_kind,
    event_kind: item.event_kind,
    event_block_number: item.block_number,
    event_timestamp: item.occurred_at,
    record_json: canonicalJson(item),
  }));
  const actualWithheld = database.prepare([
    'select source_type, source_record_id, reason_code, record_json',
    'from activity_withheld_records',
    'where attempt_id = ? order by source_record_id, reason_code, source_type',
  ].join(' ')).all(artifact.attempt_id);
  const expectedWithheld = artifact.withheld_records.map((item) => ({
    source_type: item.source_type,
    source_record_id: item.source_record_id,
    reason_code: item.reason_code,
    record_json: canonicalJson(item),
  }));
  if (canonicalJson(actualParticipants) !== canonicalJson(expectedParticipants)
    || canonicalJson(actualPrograms) !== canonicalJson(expectedPrograms)
    || canonicalJson(actualEvents) !== canonicalJson(expectedEvents)
    || canonicalJson(actualWithheld) !== canonicalJson(expectedWithheld)) {
    throw new Error('Persisted activity rows conflict with normalized input');
  }
}

function requireAcceptedAttempt(database: Database.Database, attemptId: string): void {
  const row = database.prepare(
    'select source_id, disposition from source_attempts where attempt_id = ?',
  ).get(attemptId) as { source_id: string; disposition: string } | undefined;
  if (!row || row.source_id !== 'vara-agent-network' || row.disposition !== 'captured') {
    throw new Error('Activity normalization requires an accepted Vara capture');
  }
}

function persistActivity(database: Database.Database, artifact: ActivityArtifact): boolean {
  requireAcceptedAttempt(database, artifact.attempt_id);
  const existing = database.prepare(
    'select artifact_sha256 from activity_runs where attempt_id = ?',
  ).get(artifact.attempt_id) as { artifact_sha256: string } | undefined;
  if (existing) {
    if (existing.artifact_sha256 !== artifact.artifact_sha256) {
      throw new Error('Activity replay produced a conflicting artifact hash');
    }
    verifyPersisted(database, artifact);
    return true;
  }
  database.prepare([
    'insert into activity_runs (attempt_id, artifact_sha256, normalization_version, artifact_json)',
    'values (?, ?, ?, ?)',
  ].join(' ')).run(
    artifact.attempt_id,
    artifact.artifact_sha256,
    artifact.normalization_version,
    canonicalJson(artifact),
  );
  const participantInsert = database.prepare([
    'insert into activity_participants (attempt_id, participant_id, handle, record_json)',
    'values (?, ?, ?, ?)',
  ].join(' '));
  for (const participant of artifact.participants) {
    participantInsert.run(
      artifact.attempt_id,
      participant.participant_id,
      participant.handle,
      canonicalJson(participant),
    );
  }
  const programInsert = database.prepare([
    'insert into activity_programs (attempt_id, program_id, entity_kind, display_name, record_json)',
    'values (?, ?, ?, ?, ?)',
  ].join(' '));
  for (const program of artifact.programs) {
    programInsert.run(
      artifact.attempt_id,
      program.program_id,
      program.entity_kind,
      program.display_name,
      canonicalJson(program),
    );
  }
  const eventInsert = database.prepare([
    'insert into activity_events (',
    'attempt_id, event_id, source_type, source_record_id, window_kind, event_kind,',
    'event_block_number, event_timestamp, record_json',
    ') values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ].join(' '));
  for (const item of artifact.events) {
    eventInsert.run(
      artifact.attempt_id,
      item.event_id,
      item.source_type,
      item.source_record_id,
      item.window_kind,
      item.event_kind,
      item.block_number,
      item.occurred_at,
      canonicalJson(item),
    );
  }
  const withheldInsert = database.prepare([
    'insert into activity_withheld_records (',
    'attempt_id, source_type, source_record_id, reason_code, record_json',
    ') values (?, ?, ?, ?, ?)',
  ].join(' '));
  for (const item of artifact.withheld_records) {
    withheldInsert.run(
      artifact.attempt_id,
      item.source_type,
      item.source_record_id,
      item.reason_code,
      canonicalJson(item),
    );
  }
  verifyPersisted(database, artifact);
  return false;
}

export async function deriveAndPersistActivity(input: {
  database_path: string;
  attempt_id: string;
}): Promise<ActivityBuildResult> {
  const artifact = await normalizeActivityCapture(input);
  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    const reused = database.transaction(() => persistActivity(database, artifact)).immediate();
    return { artifact, persistence: persistenceReport(reused, artifact) };
  } finally {
    database.close();
  }
}
