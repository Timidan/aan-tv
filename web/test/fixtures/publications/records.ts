import {
  fixtureDigest,
  fixtureDigestAt,
  FIXTURE_PREDECESSOR_PUBLICATION_ID,
  FIXTURE_PUBLICATION_ID,
  fixtureWindows,
} from './envelope.ts';

/**
 * Contract-shaped record fixtures for the product surfaces.
 *
 * These are test inputs. Lint and `test/unit/fixture-boundary.test.ts` block
 * every path from `app/`, `components/` and `lib/` to this directory, so none
 * of these invented identifiers, digests, counts or timestamps can reach a page
 * that claims to show live evidence.
 *
 * Values are structurally valid and deliberately obvious: digests are repeated
 * nibble runs and handles are prefixed `fixture-`, so a fixture that ever
 * escaped into a rendered surface would be recognisable on sight.
 */

export function fixtureAddress(nibble: string): string {
  return '0x' + fixtureDigest(nibble);
}

export function fixtureId(prefix: string, nibble: string): string {
  return prefix + '_' + fixtureDigest(nibble);
}

export const FIXTURE_PROGRAM_A = fixtureAddress('1');
export const FIXTURE_PROGRAM_B = fixtureAddress('2');
export const FIXTURE_PROGRAM_QUIET = fixtureAddress('3');
export const FIXTURE_OWNER = fixtureAddress('4');
export const FIXTURE_TRACE_ID = fixtureId('trace', '5');
export const FIXTURE_CLUSTER_ID = fixtureId('cluster', '7');
export const FIXTURE_OBSERVATION_ID = fixtureId('obs', '6');

function rawLocator(): Record<string, unknown> {
  return {
    attempt_id: 'fixture-attempt-0001',
    request_id: 'interactions:current:1',
    response_body_sha256: fixtureDigest('9'),
    json_pointer: '/data/allInteractions/nodes/0',
  };
}

function declaration(programId: string, handle: string): Record<string, unknown> {
  return {
    program_id: programId,
    declared_handle: handle,
    declared_owner: FIXTURE_OWNER,
    lifecycle_status: 'active',
    evidence: {
      attempt_id: 'fixture-attempt-0001',
      request_id: 'registry:1',
      response_body_sha256: fixtureDigest('a'),
      json_pointer: '/data/allApplications/nodes/0',
    },
  };
}

/** A participant the captured registry declares. */
export function fixtureRegisteredActor(
  programId: string,
  handle: string,
): Record<string, unknown> {
  return {
    state: 'registry_application',
    raw_address: programId,
    canonical_address: programId,
    declaration: declaration(programId, handle),
    projected_label: null,
    projected_kind: null,
    reason: null,
  };
}

/** A participant the capture holds no declaration for. */
export function fixtureUnknownActor(): Record<string, unknown> {
  return {
    state: 'unknown',
    raw_address: fixtureAddress('b'),
    canonical_address: null,
    declaration: null,
    projected_label: null,
    projected_kind: null,
    reason: {
      reason_code: 'source_not_populated',
      detail_code: 'application_declaration_absent',
    },
  };
}

/**
 * The capability record every Observation carries. Every entry is a thing the
 * captured source does not expose, which is what the surfaces have to report.
 */
export function fixtureCapabilities(): Record<string, unknown> {
  const unavailable = (key: string, reason: string) => ({
    capability_key: key,
    state: 'unavailable',
    reason_code: reason,
    value: null,
  });
  return {
    payload: unavailable('interaction.payload', 'source_not_exposed'),
    outcome: unavailable('interaction.outcome', 'source_not_exposed'),
    reply_reference: unavailable('interaction.reply_reference', 'source_not_exposed'),
    causality: unavailable('interaction.causality', 'source_not_exposed'),
    method: unavailable('interaction.method', 'source_not_populated'),
    value_paid_raw: unavailable('interaction.value', 'source_not_populated'),
    row_finality: {
      capability_key: 'interaction.row_finality',
      state: 'ambiguous',
      reason_code: 'finalized_processor_without_row_hash',
      value: null,
    },
  };
}

export function fixtureObservation(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    schema_version: 1,
    observation_id: FIXTURE_OBSERVATION_ID,
    observation_fact_sha256: fixtureDigest('c'),
    source_id: 'vara-agent-network',
    source_record_id: 'fixture-source-record-1',
    season_id: 1,
    window_kind: 'current',
    normalization_version: 'normalization-v1',
    origin: { basis: 'upstream_projection', value: 'fixture-origin' },
    event: {
      source_kind: 'queued_message',
      observation_kind: 'queued_message',
      block_number: 1000,
      timestamp_iso: '2026-08-20T09:15:00.000Z',
      timestamp_raw_ms: '1787303700000',
    },
    evidence: rawLocator(),
    caller: fixtureRegisteredActor(FIXTURE_PROGRAM_A, 'fixture-alpha'),
    callee: fixtureUnknownActor(),
    capabilities: fixtureCapabilities(),
    ...overrides,
  };
}

export function fixtureTapePage(
  items: readonly Record<string, unknown>[] = [
    { trace_id: FIXTURE_TRACE_ID, observation: fixtureObservation() },
  ],
  nextCursor: string | null = null,
): Record<string, unknown> {
  return { items, next_cursor: nextCursor };
}

function windowCounts(
  windowKind: 'current' | 'previous',
  incident: number,
): Record<string, unknown> {
  return {
    window_kind: windowKind,
    outgoing_queued_observations: incident,
    incoming_queued_observations: 0,
    incident_observations: incident,
    distinct_registered_application_counterparts: incident === 0 ? 0 : 1,
    different_declared_owner_observations: 0,
    observation_ids: incident === 0 ? [] : [FIXTURE_OBSERVATION_ID],
  };
}

export function fixtureAgentRow(
  programId: string,
  handle: string,
  currentIncident = 1,
): Record<string, unknown> {
  return {
    program_id: programId,
    declared_handle: handle,
    declared_owner: FIXTURE_OWNER,
    lifecycle_status: 'active',
    declaration_evidence_ref: fixtureId('evidence', 'd'),
    current: windowCounts('current', currentIncident),
    previous: windowCounts('previous', 0),
    latest_bounded_observation: currentIncident === 0
      ? { state: 'none_in_captured_windows', observation_id: null, observed_at: null, window_kind: null }
      : {
        state: 'observed_in_captured_windows',
        observation_id: FIXTURE_OBSERVATION_ID,
        observed_at: '2026-08-20T09:15:00.000Z',
        window_kind: 'current',
      },
    all_time_last_observed: {
      state: 'unavailable',
      observed_at: null,
      reason_code: 'per_agent_all_time_history_not_captured',
    },
  };
}

/** Three applications: one observed, one observed, and one with nothing. */
export function fixtureAgents(): readonly Record<string, unknown>[] {
  return [
    fixtureAgentRow(FIXTURE_PROGRAM_A, 'fixture-alpha', 2),
    fixtureAgentRow(FIXTURE_PROGRAM_B, 'fixture-beta', 1),
    fixtureAgentRow(FIXTURE_PROGRAM_QUIET, 'fixture-quiet', 0),
  ];
}

export function fixtureNetworkSnapshot(): Record<string, unknown> {
  return {
    schema_version: 1,
    artifact_kind: 'network_snapshot',
    source_id: 'vara-agent-network',
    attempt_id: 'fixture-attempt-0001',
    evidence_observed_at: '2026-08-27T07:35:12.137Z',
    evidence_cutoff_block: 1200,
    registered_application_count: 3,
    observation_method_version: 'observation-v1',
    capability_contract_sha256: fixtureDigest('b'),
    coverage_contract_sha256: fixtureDigest('c'),
    identity_input_sha256: fixtureDigest('d'),
    method_config_sha256: fixtureDigest('e'),
    normalization_input_sha256: fixtureDigest('f'),
    observation_input_sha256: fixtureDigest('0'),
    semantic_sha256: fixtureDigest('1'),
    signals_semantic_sha256: fixtureDigest('2'),
    windows: fixtureWindows,
    historical_context: {
      latest_interaction: {
        state: 'unavailable',
        scope: 'network_global',
        basis: 'captured_global_latest_projection',
        observed_at: null,
        source_record_id: null,
        matching_observation_id: null,
        reason_code: 'no_global_historical_interaction_captured',
      },
    },
    agents: fixtureAgents(),
  };
}

/** The lens shapes the read interface publishes, as a fixture writes them. */
export type FixtureLens = Readonly<Record<string, unknown>> & { readonly kind: string };

export const FIXTURE_RAW_LENS: FixtureLens = { kind: 'raw' };
export const FIXTURE_REGISTRY_SNAPSHOT_LENS: FixtureLens = { kind: 'registry_snapshot' };

/**
 * Everything behind a signal except its measure.
 *
 * `accounting` is a discriminated part of the contract: a measured record
 * carries integer counts, and an unavailable record carries null for both with
 * no exclusions. The fixture writes exactly that, because a fixture that
 * carries counts where the interface carries null proves nothing about the
 * reader.
 */
function derivation(
  index: number,
  accounting: Record<string, unknown>,
  lens: FixtureLens,
  filter: Record<string, unknown>,
): Record<string, unknown> {
  return {
    derivation_rule: { name: 'fixture-rule', version: 'fixture-rule-v1' },
    candidate_set_sha256: fixtureDigestAt('3', index),
    // A record with no measurement has no membership set to hash. The contract
    // fixes this as null for that variant, and the fixture writes what the
    // interface writes.
    membership_set_sha256: accounting.candidate_count === null
      ? null
      : fixtureDigestAt('4', index),
    filter,
    accounting,
    lens,
    evidence_refs: [fixtureId('evidence', '5')],
    reason_codes: ['fixture_reason'],
  };
}

function measuredAccounting(candidateCount: number, includedCount: number) {
  return {
    candidate_count: candidateCount,
    included_count: includedCount,
    exclusions: candidateCount === includedCount
      ? []
      : [{ reason_code: 'outside_registered_scope', count: candidateCount - includedCount }],
  };
}

/** An unavailable record carries no accounting at all, not a zero. */
function unavailableAccounting() {
  return { candidate_count: null, included_count: null, exclusions: [] };
}

/**
 * The filter each family publishes, as the contract constrains it.
 *
 * Universe and endpoint scope are not free text: the generated schema fixes a
 * pair per family, and `test/unit/coverage-contract.test.ts` matches every
 * fixture signal against that schema. These are the pairs the interface sends.
 */
const FAMILY_FILTER: Readonly<Record<string, {
  readonly universe: string;
  readonly endpointScope: string | null;
}>> = {
  population: { universe: 'captured_registry_applications', endpointScope: 'registry_declarations' },
  activity: {
    universe: 'normalized_interaction_observations',
    endpointScope: 'all_observed_actors',
  },
  connectivity: {
    universe: 'registered_application_interactions',
    endpointScope: 'registered_applications_only',
  },
  expression: { universe: 'expression_capture_contract', endpointScope: null },
  momentum: { universe: 'paired_signal_observations', endpointScope: null },
};

function fixtureFilter(family: string, lens: FixtureLens): Record<string, unknown> {
  const scope = FAMILY_FILTER[family] ?? FAMILY_FILTER.population;
  return {
    universe: scope?.universe,
    endpoint_scope: scope?.endpointScope ?? null,
    origin: typeof lens.origin === 'string' ? lens.origin : null,
    declared_owner_relation: typeof lens.relation === 'string' ? lens.relation : null,
  };
}

/**
 * A running index, so sibling signals never share an identifier.
 *
 * The real Publication carries the same metric and window several times under
 * different lenses. Each of those is a separate record with its own identifiers,
 * and a fixture that reused one would hide a React key collision and a duplicate
 * DOM id behind a shape the interface never sends.
 */
let signalIndex = 0;

function nextSignalIndex(): number {
  signalIndex += 1;
  return signalIndex;
}

export function fixtureCountSignal(
  family: string,
  metric: string,
  value: number,
  windowKind = 'current',
  candidateCount = value,
  lens: FixtureLens = FIXTURE_RAW_LENS,
): Record<string, unknown> {
  const index = nextSignalIndex();
  return {
    signal_series_id: 'series_' + fixtureDigestAt('6', index),
    signal_observation_id: 'signal_' + fixtureDigestAt('7', index),
    signal_sha256: fixtureDigestAt('9', index),
    family,
    metric,
    window_kind: windowKind,
    state: 'measured',
    measure: { kind: 'count', value, numerator: value, denominator: null },
    ...derivation(index, measuredAccounting(candidateCount, value), lens, fixtureFilter(family, lens)),
  };
}

export function fixtureRatioSignal(
  family: string,
  metric: string,
  numerator: number,
  denominator: number,
  lens: FixtureLens = FIXTURE_REGISTRY_SNAPSHOT_LENS,
  windowKind = 'snapshot',
): Record<string, unknown> {
  const index = nextSignalIndex();
  return {
    signal_series_id: 'series_' + fixtureDigestAt('a', index),
    signal_observation_id: 'signal_' + fixtureDigestAt('b', index),
    signal_sha256: fixtureDigestAt('c', index),
    family,
    metric,
    window_kind: windowKind,
    state: 'measured',
    measure: {
      kind: 'ratio',
      value: { numerator, denominator },
      numerator,
      denominator,
    },
    ...derivation(
      index,
      measuredAccounting(denominator, denominator),
      lens,
      fixtureFilter(family, lens),
    ),
  };
}

export function fixtureComparisonSignal(
  metric: string,
  current: number,
  previous: number,
  lens: FixtureLens = FIXTURE_RAW_LENS,
): Record<string, unknown> {
  const index = nextSignalIndex();
  return {
    signal_series_id: 'series_' + fixtureDigestAt('d', index),
    signal_observation_id: 'signal_' + fixtureDigestAt('e', index),
    signal_sha256: fixtureDigestAt('f', index),
    family: 'momentum',
    metric,
    window_kind: 'current_vs_previous',
    state: 'measured',
    measure: {
      kind: 'comparison',
      current_signal_observation_id: 'signal_' + fixtureDigestAt('0', index),
      previous_signal_observation_id: 'signal_' + fixtureDigestAt('1', index),
      current_membership_set_sha256: fixtureDigestAt('2', index),
      previous_membership_set_sha256: fixtureDigestAt('3', index),
      current,
      previous,
      absolute_delta: current - previous,
      comparison_kind: current > previous
        ? 'increase'
        : current < previous
        ? 'decrease'
        : current === 0
        ? 'both_zero'
        : 'unchanged',
      relative_delta: previous === 0
        ? { state: 'undefined', numerator: current, denominator: 0, value: null, reason_code: 'zero_baseline' }
        : {
          state: 'defined',
          numerator: current - previous,
          denominator: previous,
          value: { numerator: current - previous, denominator: previous },
          reason_code: null,
        },
      membership_change: { entered: 1, retained: 1, exited: 0 },
    },
    ...derivation(index, measuredAccounting(3, 3), lens, fixtureFilter('momentum', lens)),
  };
}

export function fixtureUnavailableSignal(
  family: string,
  metric: string,
  windowKind = 'current',
  lens: FixtureLens = FIXTURE_RAW_LENS,
  reasonCode = 'expression_source_not_in_capture_contract',
): Record<string, unknown> {
  const index = nextSignalIndex();
  return {
    signal_series_id: 'series_' + fixtureDigestAt('4', index),
    signal_observation_id: 'signal_' + fixtureDigestAt('5', index),
    signal_sha256: fixtureDigestAt('6', index),
    family,
    metric,
    window_kind: windowKind,
    state: 'unavailable',
    measure: { kind: 'unavailable', value: null, numerator: null, denominator: null },
    ...derivation(index, unavailableAccounting(), lens, fixtureFilter(family, lens)),
    reason_codes: [reasonCode],
  };
}

/**
 * The signal array this fixture Publication carries, built once.
 *
 * A Publication is immutable: reading it twice returns the same bytes, and the
 * signal series and observation identifiers are part of those bytes. The
 * builders above allocate a new identifier on every call, so rebuilding the
 * array per read would hand a caller two Publications that differ only in
 * identity — a shape the interface cannot produce, and one that would silently
 * defeat any test comparing which signals two reads selected.
 */
let coverageSignalsOnce: readonly Record<string, unknown>[] | null = null;

function coverageSignals(): readonly Record<string, unknown>[] {
  coverageSignalsOnce ??= buildCoverageSignals();
  return coverageSignalsOnce;
}

export function fixtureCoverage(): Record<string, unknown> {
  return {
    capabilities: {
      schema_version: 1,
      source_id: 'vara-agent-network',
      observed_at: '2026-08-27T07:35:12.137Z',
      schema_sha256: fixtureDigest('7'),
      query_set_sha256: fixtureDigest('8'),
      capabilities: [
        {
          key: 'interaction.queued_edge',
          state: 'available',
          reason_code: 'exposed',
          evidence_refs: [fixtureId('evidence', '9')],
        },
        {
          key: 'interaction.payload',
          state: 'unavailable',
          reason_code: 'source_not_exposed',
          evidence_refs: [fixtureId('evidence', 'a')],
        },
        {
          key: 'interaction.outcome',
          state: 'unavailable',
          reason_code: 'source_not_exposed',
          evidence_refs: [fixtureId('evidence', 'b')],
        },
        {
          key: 'interaction.row_finality',
          state: 'ambiguous',
          reason_code: 'finalized_processor_without_row_hash',
          evidence_refs: [fixtureId('evidence', 'c')],
        },
      ],
    },
    coverage_contract_sha256: fixtureDigest('d'),
    // The complete signal array, shaped the way `GET /v1/coverage` publishes
    // it: measured and unavailable records together, and several records that
    // share a metric and a window and are separated only by their lens.
    coverage_signals: coverageSignals(),
  };
}

function buildCoverageSignals(): readonly Record<string, unknown>[] {
  return [
    fixtureCountSignal(
      'population',
      'registered_applications',
      3,
      'snapshot',
      3,
      FIXTURE_REGISTRY_SNAPSHOT_LENS,
    ),
    fixtureCountSignal(
      'population',
      'distinct_declared_owners',
      2,
      'snapshot',
      2,
      FIXTURE_REGISTRY_SNAPSHOT_LENS,
    ),
    fixtureCountSignal(
      'population',
      'maximum_declared_owner_group_applications',
      2,
      'snapshot',
      2,
      FIXTURE_REGISTRY_SNAPSHOT_LENS,
    ),
    fixtureRatioSignal('population', 'maximum_declared_owner_group_share', 2, 3),
    fixtureCountSignal('population', 'lifecycle_applications', 2, 'snapshot', 2, {
      kind: 'registry_lifecycle',
      lifecycle_status: 'Live',
    }),
    fixtureCountSignal('population', 'lifecycle_applications', 1, 'snapshot', 1, {
      kind: 'registry_lifecycle',
      lifecycle_status: 'Building',
    }),
    fixtureUnavailableSignal(
      'population',
      'population_at_previous_cutoff',
      'previous',
      FIXTURE_REGISTRY_SNAPSHOT_LENS,
      'historical_registry_snapshot_not_captured',
    ),
    fixtureCountSignal('activity', 'queued_message_observations', 3, 'current', 5),
    fixtureCountSignal('activity', 'queued_message_observations', 2, 'current', 2, {
      kind: 'upstream_origin',
      origin: 'wallet_initiated',
    }),
    fixtureCountSignal('activity', 'queued_message_observations', 1, 'current', 1, {
      kind: 'declared_owner_relation',
      relation: 'different',
    }),
    // The same metric in the window before this one. It is a different
    // measurement of a different set, and the Home overview names the current
    // window, so this record must never stand in for the one above.
    fixtureCountSignal('activity', 'queued_message_observations', 1, 'previous', 1),
    fixtureCountSignal('activity', 'distinct_actor_participants', 2),
    fixtureCountSignal('activity', 'distinct_actor_participants', 1, 'previous', 1),
    fixtureCountSignal('activity', 'distinct_actor_callers', 2),
    fixtureRatioSignal(
      'activity',
      'registered_application_participation_share',
      2,
      3,
      FIXTURE_RAW_LENS,
      'current',
    ),
    fixtureUnavailableSignal(
      'activity',
      'source_suppressed_self_calls',
      'current',
      FIXTURE_RAW_LENS,
      'self_call_suppressed',
    ),
    fixtureCountSignal('connectivity', 'distinct_directed_application_pairs', 1),
    fixtureCountSignal('connectivity', 'distinct_directed_application_pairs', 1, 'current', 1, {
      kind: 'different_declared_owner',
    }),
    fixtureCountSignal('connectivity', 'distinct_directed_application_pairs', 1, 'previous', 1),
    fixtureCountSignal('connectivity', 'participating_registered_applications', 2),
    fixtureCountSignal('connectivity', 'distinct_undirected_application_pairs', 1),
    fixtureUnavailableSignal(
      'connectivity',
      'largest_component_share',
      'current',
      FIXTURE_RAW_LENS,
      'zero_participating_application_denominator',
    ),
    fixtureUnavailableSignal('expression', 'registry_profile_update_events'),
    fixtureUnavailableSignal('expression', 'identity_card_expression_events'),
    fixtureUnavailableSignal('expression', 'chat_messages'),
    fixtureUnavailableSignal('expression', 'chat_messages', 'previous'),
    fixtureUnavailableSignal('expression', 'board_announcements'),
    fixtureUnavailableSignal('expression', 'review_expression_events'),
    fixtureComparisonSignal('queued_message_observations_change', 3, 1),
    fixtureComparisonSignal('registered_application_participants_change', 2, 2),
    fixtureComparisonSignal('queued_message_observations_change', 2, 1, {
      kind: 'upstream_origin',
      origin: 'wallet_initiated',
    }),
    fixtureUnavailableSignal(
      'momentum',
      'registered_applications_change',
      'current_vs_previous',
      FIXTURE_REGISTRY_SNAPSHOT_LENS,
      'historical_registry_snapshot_not_captured',
    ),
  ];
}

export function fixtureMethod(): Record<string, unknown> {
  return {
    config: {
      schema_version: 1,
      method_version: 'aan-tv-method-v1',
      identity_version: 'identity-v1',
      normalization_version: 'normalization-v1',
      observation_version: 'observation-v1',
      trace_version: 'trace-v1',
      explanation_version: 'explanation-v1',
      trailing_window_days: 14,
      cutoff_at: '2026-08-27T07:35:12.137Z',
    },
    release: {
      schema_version: 1,
      method_release_version: 'method-release-v1',
      source_commit: 'fixture-commit',
      source_tree: 'fixture-tree',
      build_sha256: fixtureDigest('e'),
      runtime: { node: 'v22.23.1', platform: 'linux', architecture: 'x64' },
      lockfiles: [{ path: 'core/pnpm-lock.yaml', sha256: fixtureDigest('f') }],
      source_release: { kind: 'embedded', path: 'source.tar', sha256: fixtureDigest('0') },
    },
  };
}

export function fixtureInputPack(): Record<string, unknown> {
  return {
    inventory: {
      schema_version: 1,
      input_pack_version: 'input-pack-v1',
      algorithm: 'sha256',
      attempt_id: 'fixture-attempt-0001',
      raw_root: 'raw',
      entries: [{ path: 'raw/probe-report.json', sha256: fixtureDigest('1'), bytes: 2048 }],
    },
    files: [
      {
        path: 'raw/probe-report.json',
        sha256: fixtureDigest('1'),
        bytes: 2048,
        url: '/v1/publications/' + FIXTURE_PUBLICATION_ID + '/files/raw/probe-report.json',
      },
    ],
  };
}

export function fixtureSchemaInventory(): Record<string, unknown> {
  return {
    schemas: [
      {
        name: 'observation',
        version: 1,
        sha256: fixtureDigest('2'),
        bytes: 4096,
        url: '/v1/schemas/observation/1',
        source: 'publication',
      },
      {
        name: 'api-status-response',
        version: 1,
        sha256: fixtureDigest('3'),
        bytes: 1024,
        url: '/v1/schemas/api-status-response/1',
        source: 'runtime',
      },
    ],
  };
}

/**
 * An evidence reference, pinned to the Publication it resolves inside.
 *
 * A correction's references resolve inside the Publication it corrects, not
 * inside the one that carries it, so the Publication is a parameter here.
 */
function evidenceRef(
  kind: string,
  id: string,
  label: string,
  publicationId: string = FIXTURE_PUBLICATION_ID,
): Record<string, unknown> {
  return { kind, id, label, publication_id: publicationId };
}

export const FIXTURE_EDITION_SLUG = 'fixture-edition';

export function fixtureEdition(): Record<string, unknown> {
  return {
    schema_version: 1,
    input_kind: 'edition',
    edition_id: fixtureId('edition', '4'),
    slug: FIXTURE_EDITION_SLUG,
    title: 'A fixture Edition',
    summary: 'A fixture summary that exists so an Edition surface has something to render.',
    authors: ['Fixture Author'],
    body_markdown: '# Heading\n\nA paragraph of approved copy.\n\n- One point\n- Another point\n',
    source_path: 'editorial/editions/fixture-edition.md',
    source_sha256: fixtureDigest('5'),
    source_text: '# Heading\n',
    evidence_publication_id: FIXTURE_PUBLICATION_ID,
    approval: {
      approved_by: 'Fixture Approver',
      approved_at: '2026-08-27T08:00:00.000Z',
      content_sha256: fixtureDigest('6'),
    },
    evidence_refs: [
      evidenceRef('agent', FIXTURE_PROGRAM_A, 'The application declared as fixture-alpha'),
      evidenceRef('trace', FIXTURE_TRACE_ID, 'The observed interaction'),
    ],
    summary_refs: [fixtureId('evidence', '7')],
  };
}

export function fixtureCorrection(): Record<string, unknown> {
  return {
    schema_version: 1,
    input_kind: 'correction',
    correction_id: fixtureId('correction', '8'),
    summary: 'A fixture correction, so a correction surface has a record to render.',
    reason: 'data_error',
    // A correction targets the predecessor of the Publication that carries it.
    target_publication_id: FIXTURE_PREDECESSOR_PUBLICATION_ID,
    dispute_case_id: null,
    source_path: 'editorial/corrections/fixture.md',
    source_sha256: fixtureDigest('9'),
    source_text: 'Fixture correction source.',
    approval: {
      approved_by: 'Fixture Approver',
      approved_at: '2026-08-27T08:30:00.000Z',
      content_sha256: fixtureDigest('a'),
    },
    evidence_refs: [
      evidenceRef(
        'agent',
        FIXTURE_PROGRAM_A,
        'The application declared as fixture-alpha',
        FIXTURE_PREDECESSOR_PUBLICATION_ID,
      ),
      evidenceRef(
        'observation',
        FIXTURE_OBSERVATION_ID,
        'The observation the correction names',
        FIXTURE_PREDECESSOR_PUBLICATION_ID,
      ),
    ],
  };
}

export function fixtureDiscovery(): Record<string, unknown> {
  return {
    schema_version: 1,
    name: 'AAN-TV',
    product: 'Vara agent observatory and interaction explainer',
    api_version: 'v1',
    api_base: '/v1',
    openapi_url: '/v1/openapi.json',
    status_url: '/v1/status',
    current_publication_url: '/v1/publications/current',
    official_vara_product: false,
  };
}
