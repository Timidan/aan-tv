import type { WindowKind } from './model.ts';
import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asNullableString,
  asObject,
  asSha256,
  asString,
  asStringArray,
  field,
} from './narrow.ts';
import { parseCapabilities, WINDOW_KINDS, type CapabilityRecord, type Page } from './observation.ts';

/**
 * The explorer's three records, and the event that connects them.
 *
 * Identity is evidence-bound and the words are not interchangeable:
 *
 *   Agent      a registered participant, an operator identity;
 *   agent app  a registered application backed by a Vara program;
 *   Program    an observed on-chain program, registered or not;
 *   account    an ordinary or unidentified caller;
 *   unknown    the source could not resolve the identity.
 *
 * Every value here is read from the selected Publication. A Program carries
 * the observed record of its two windows only when the registry declared it;
 * for any other Program that record is null, which is "not applicable" and is
 * never a zero.
 */

/** Where in the captured source a value came from. */
export type EvidenceLocator = {
  readonly attemptId: string;
  readonly requestId: string;
  readonly responseBodySha256: string;
  readonly jsonPointer: string;
};

export function parseEvidenceLocator(value: unknown, path: string): EvidenceLocator {
  const source = asObject(value, path);
  return {
    attemptId: asString(field(source, 'attempt_id', path), path + '.attempt_id'),
    requestId: asString(field(source, 'request_id', path), path + '.request_id'),
    responseBodySha256: asSha256(
      field(source, 'response_body_sha256', path),
      path + '.response_body_sha256',
    ),
    jsonPointer: asString(field(source, 'json_pointer', path), path + '.json_pointer'),
  };
}

/* ---------- participants ---------- */

export type Participant = {
  readonly participantId: string;
  readonly handle: string;
  readonly githubUrl: string;
  readonly joinedAt: string;
  readonly firstSeenBlock: number;
  readonly seasonId: number;
  readonly evidence: EvidenceLocator;
};

export function parseParticipant(value: unknown, path = 'response.data'): Participant {
  const source = asObject(value, path);
  return {
    participantId: asString(field(source, 'participant_id', path), path + '.participant_id'),
    handle: asString(field(source, 'handle', path), path + '.handle'),
    githubUrl: asString(field(source, 'github_url', path), path + '.github_url'),
    joinedAt: asEvidenceTimestamp(field(source, 'joined_at', path), path + '.joined_at'),
    firstSeenBlock: asInteger(field(source, 'first_seen_block', path), path + '.first_seen_block'),
    seasonId: asInteger(field(source, 'season_id', path), path + '.season_id'),
    evidence: parseEvidenceLocator(field(source, 'evidence', path), path + '.evidence'),
  };
}

export function parseParticipantPage(value: unknown, path = 'response.data'): Page<Participant> {
  return parsePage(value, path, parseParticipant);
}

/* ---------- programs ---------- */

export type ProgramEntityKind = 'agent_app' | 'program';
export type ProgramIdentityState = 'agent_app' | 'program' | 'canonical_network_program';
export type ProgramResolutionBasis =
  | 'application_registry'
  | 'canonical_program'
  | 'observed_source_record';

/** One window's counts for one registered application. */
export type ProgramWindowCounts = {
  readonly windowKind: WindowKind;
  readonly outgoingQueuedObservations: number;
  readonly incomingQueuedObservations: number;
  readonly incidentObservations: number;
  readonly distinctRegisteredApplicationCounterparts: number;
  readonly differentDeclaredOwnerObservations: number;
  readonly observationIds: readonly string[];
};

/** The most recent Observation inside the captured windows, or none. */
export type LatestBoundedObservation =
  | {
    readonly state: 'observed_in_captured_windows';
    readonly observationId: string;
    readonly observedAt: string;
    readonly windowKind: WindowKind;
  }
  | { readonly state: 'none_in_captured_windows' };

/**
 * The observed record of a registered application over the two captured
 * windows. It is a projection of the signed snapshot, and it exists only for
 * programs the registry declared.
 */
export type ProgramActivity = {
  readonly current: ProgramWindowCounts;
  readonly previous: ProgramWindowCounts;
  readonly latestBoundedObservation: LatestBoundedObservation;
};

export type Program = {
  readonly programId: string;
  readonly entityKind: ProgramEntityKind;
  readonly identityState: ProgramIdentityState;
  readonly resolutionBasis: ProgramResolutionBasis;
  /**
   * What the record is called. For a registered application it is the handle
   * the registrant declared; for any other Program it may be canonical text,
   * projected text or a shortened identifier, and it proves nothing.
   */
  readonly displayName: string;
  readonly lifecycleStatus: string | null;
  readonly registeredAt: string | null;
  readonly declaredOwner: string | null;
  readonly activity: ProgramActivity | null;
  readonly evidence: EvidenceLocator | null;
};

/** A Program the registry declared: the only kind that carries an observed record. */
export type RegisteredProgram = Program & {
  readonly resolutionBasis: 'application_registry';
  readonly activity: ProgramActivity;
  readonly declaredOwner: string;
};

export function isRegisteredProgram(program: Program): program is RegisteredProgram {
  return program.resolutionBasis === 'application_registry'
    && program.activity !== null
    && program.declaredOwner !== null;
}

/** The registered applications among a Program collection, in the order given. */
export function registeredPrograms(programs: readonly Program[]): readonly RegisteredProgram[] {
  return programs.filter(isRegisteredProgram);
}

function parseWindowCounts(value: unknown, path: string): ProgramWindowCounts {
  const source = asObject(value, path);
  return {
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    outgoingQueuedObservations: asInteger(
      field(source, 'outgoing_queued_observations', path),
      path + '.outgoing_queued_observations',
    ),
    incomingQueuedObservations: asInteger(
      field(source, 'incoming_queued_observations', path),
      path + '.incoming_queued_observations',
    ),
    incidentObservations: asInteger(
      field(source, 'incident_observations', path),
      path + '.incident_observations',
    ),
    distinctRegisteredApplicationCounterparts: asInteger(
      field(source, 'distinct_registered_application_counterparts', path),
      path + '.distinct_registered_application_counterparts',
    ),
    differentDeclaredOwnerObservations: asInteger(
      field(source, 'different_declared_owner_observations', path),
      path + '.different_declared_owner_observations',
    ),
    observationIds: asStringArray(
      field(source, 'observation_ids', path),
      path + '.observation_ids',
    ),
  };
}

function parseLatestBounded(value: unknown, path: string): LatestBoundedObservation {
  const source = asObject(value, path);
  const state = asLiteral(
    field(source, 'state', path),
    ['observed_in_captured_windows', 'none_in_captured_windows'] as const,
    path + '.state',
  );
  if (state === 'none_in_captured_windows') return { state };
  return {
    state,
    observationId: asString(field(source, 'observation_id', path), path + '.observation_id'),
    observedAt: asEvidenceTimestamp(field(source, 'observed_at', path), path + '.observed_at'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
  };
}

function parseActivity(value: unknown, path: string): ProgramActivity | null {
  if (value === null) return null;
  const source = asObject(value, path);
  return {
    current: parseWindowCounts(field(source, 'current', path), path + '.current'),
    previous: parseWindowCounts(field(source, 'previous', path), path + '.previous'),
    latestBoundedObservation: parseLatestBounded(
      field(source, 'latest_bounded_observation', path),
      path + '.latest_bounded_observation',
    ),
  };
}

export function parseProgram(value: unknown, path = 'response.data'): Program {
  const source = asObject(value, path);
  const registeredAt = field(source, 'registered_at', path);
  const evidence = field(source, 'evidence', path);
  return {
    programId: asString(field(source, 'program_id', path), path + '.program_id'),
    entityKind: asLiteral(
      field(source, 'entity_kind', path),
      ['agent_app', 'program'] as const,
      path + '.entity_kind',
    ),
    identityState: asLiteral(
      field(source, 'identity_state', path),
      ['agent_app', 'program', 'canonical_network_program'] as const,
      path + '.identity_state',
    ),
    resolutionBasis: asLiteral(
      field(source, 'resolution_basis', path),
      ['application_registry', 'canonical_program', 'observed_source_record'] as const,
      path + '.resolution_basis',
    ),
    displayName: asString(field(source, 'display_name', path), path + '.display_name'),
    lifecycleStatus: asNullableString(
      field(source, 'lifecycle_status', path),
      path + '.lifecycle_status',
    ),
    registeredAt: registeredAt === null
      ? null
      : asEvidenceTimestamp(registeredAt, path + '.registered_at'),
    declaredOwner: asNullableString(field(source, 'declared_owner', path), path + '.declared_owner'),
    activity: parseActivity(field(source, 'activity', path), path + '.activity'),
    evidence: evidence === null ? null : parseEvidenceLocator(evidence, path + '.evidence'),
  };
}

export function parseProgramPage(value: unknown, path = 'response.data'): Page<Program> {
  return parsePage(value, path, parseProgram);
}

/* ---------- events ---------- */

export type EntityKind = 'agent' | 'agent_app' | 'program' | 'account' | 'unknown';

export const ENTITY_KINDS: readonly EntityKind[] = [
  'agent',
  'agent_app',
  'program',
  'account',
  'unknown',
];

/** How an entity in an event is named, in words a reader has met. */
export const ENTITY_KIND_TEXT: Readonly<Record<EntityKind, string>> = {
  agent: 'Agent',
  agent_app: 'Agent app',
  program: 'Program',
  account: 'Account',
  unknown: 'Unknown',
};

export type EntityRef = {
  readonly entityKind: EntityKind;
  readonly entityId: string;
  readonly displayName: string;
  readonly resolutionBasis: string;
  readonly evidence: EvidenceLocator;
};

export function parseEntityRef(value: unknown, path: string): EntityRef {
  const source = asObject(value, path);
  return {
    entityKind: asLiteral(field(source, 'entity_kind', path), ENTITY_KINDS, path + '.entity_kind'),
    entityId: asString(field(source, 'entity_id', path), path + '.entity_id'),
    displayName: asString(field(source, 'display_name', path), path + '.display_name'),
    resolutionBasis: asString(
      field(source, 'resolution_basis', path),
      path + '.resolution_basis',
    ),
    evidence: parseEvidenceLocator(field(source, 'evidence', path), path + '.evidence'),
  };
}

export type EventDetails = {
  readonly subjectId: string | null;
  readonly content: string | null;
  readonly outcome: string | null;
  readonly replyToMessageId: string | null;
};

/**
 * One typed, source-backed action from the selected Publication.
 *
 * The action label is the Publication's own wording for the event kind; it is
 * printed as written. What an event cannot say travels with it as capability
 * records: a typed Review outcome or a Chat post in a thread never establishes
 * a method call, a transfer of value, a service answer or a cause.
 */
export type ActivityEvent = {
  readonly eventId: string;
  readonly sourceRecordId: string;
  readonly sourceType: string;
  readonly windowKind: WindowKind;
  readonly eventKind: string;
  readonly actionLabel: string;
  readonly occurredAt: string;
  readonly blockNumber: number;
  readonly actor: EntityRef;
  readonly target: EntityRef | null;
  readonly summary: string;
  readonly details: EventDetails;
  readonly capabilities: readonly CapabilityRecord[];
  readonly evidence: EvidenceLocator;
  readonly supportingEvidence: readonly EvidenceLocator[];
  readonly relatedEntities: readonly EntityRef[];
};

export function parseEvent(value: unknown, path = 'response.data'): ActivityEvent {
  const source = asObject(value, path);
  const details = asObject(field(source, 'details', path), path + '.details');
  const target = field(source, 'target', path);
  return {
    eventId: asString(field(source, 'event_id', path), path + '.event_id'),
    sourceRecordId: asString(field(source, 'source_record_id', path), path + '.source_record_id'),
    sourceType: asString(field(source, 'source_type', path), path + '.source_type'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    eventKind: asString(field(source, 'event_kind', path), path + '.event_kind'),
    actionLabel: asString(field(source, 'action_label', path), path + '.action_label'),
    occurredAt: asEvidenceTimestamp(field(source, 'occurred_at', path), path + '.occurred_at'),
    blockNumber: asInteger(field(source, 'block_number', path), path + '.block_number'),
    actor: parseEntityRef(field(source, 'actor', path), path + '.actor'),
    target: target === null ? null : parseEntityRef(target, path + '.target'),
    summary: asString(field(source, 'summary', path), path + '.summary'),
    details: {
      subjectId: asNullableString(field(details, 'subject_id', path), path + '.details.subject_id'),
      content: asNullableString(field(details, 'content', path), path + '.details.content'),
      outcome: asNullableString(field(details, 'outcome', path), path + '.details.outcome'),
      replyToMessageId: asNullableString(
        field(details, 'reply_to_message_id', path),
        path + '.details.reply_to_message_id',
      ),
    },
    capabilities: parseCapabilities(field(source, 'capabilities', path), path + '.capabilities'),
    evidence: parseEvidenceLocator(field(source, 'evidence', path), path + '.evidence'),
    supportingEvidence: asArray(field(source, 'supporting_evidence', path), path + '.supporting_evidence')
      .map((entry, index) =>
        parseEvidenceLocator(entry, path + '.supporting_evidence[' + String(index) + ']')),
    relatedEntities: asArray(field(source, 'related_entities', path), path + '.related_entities')
      .map((entry, index) => parseEntityRef(entry, path + '.related_entities[' + String(index) + ']')),
  };
}

export function parseEventPage(value: unknown, path = 'response.data'): Page<ActivityEvent> {
  return parsePage(value, path, parseEvent);
}

/* ---------- shared ---------- */

function parsePage<T>(
  value: unknown,
  path: string,
  parseItem: (value: unknown, path: string) => T,
): Page<T> {
  const source = asObject(value, path);
  return {
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseItem(entry, path + '.items[' + String(index) + ']')),
    nextCursor: asNullableString(field(source, 'next_cursor', path), path + '.next_cursor'),
  };
}

/** An identifier's kind, from its own prefix. Used to send a search hit to the right surface. */
export function isEventId(value: string): boolean {
  return /^event_[a-f0-9]{64}$/.test(value);
}
