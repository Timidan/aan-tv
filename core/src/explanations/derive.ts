import { Value } from '@sinclair/typebox/value';

import {
  canonicalJson,
  compareText,
  contentSha256,
  stableId,
} from '../evidence/canonical.js';
import {
  NormalizationArtifactSchema,
  type NormalizationArtifact,
  type NormalizedObservation,
} from '../evidence/normalize.js';
import {
  ObservationArtifactSchema,
  type ObservationArtifact,
  type SignalRecord,
} from '../observations/types.js';
import { buildTraceArtifact } from '../traces/builder.js';
import {
  TraceArtifactSchema,
  type Trace,
  type TraceArtifact,
} from '../traces/types.js';
import { buildExplanationClaim } from './claim-builder.js';
import { buildExplanationEvidence } from './evidence.js';
import {
  analyzeTraceGraph,
  analyzeWindowComponents,
  type GraphActorReference,
  type TraceGraphAnalysis,
} from './graph-walk.js';
import { buildExplanationLimitation } from './limitations.js';
import { renderExplanationViews } from './render.js';
import { compareExplanationClaims } from './ordering.js';
import {
  ExplanationArtifactSchema,
  ExplanationSchema,
  type Explanation,
  type ExplanationActor,
  type ExplanationArtifact,
  type ExplanationClaim,
  type ExplanationEvidence,
  type ExplanationLimitation,
  type ExplanationSubject,
} from './types.js';

export const ExplanationMethodV1 = Object.freeze({
  method_version: 'explanation-v1' as const,
  subjects: Object.freeze(['trace', 'network_window'] as const),
  claim_ordering: 'reviewed_kind_then_semantic_key' as const,
  timeline_ordering: 'numeric_timestamp_then_observation_id' as const,
  cycle_witness: 'closed_directed_path_including_self_loops' as const,
  renderer: 'deterministic-templates-v1' as const,
  model_role: 'optional_claim_id_permutation_only' as const,
  quoted_source_policy: 'untrusted_data_segments' as const,
});

export const explanationMethodContractSha256 = contentSha256(ExplanationMethodV1);

class EvidenceCatalog {
  readonly #items = new Map<string, ExplanationEvidence>();

  add(input: Parameters<typeof buildExplanationEvidence>[0]): ExplanationEvidence {
    const evidence = buildExplanationEvidence(input);
    const prior = this.#items.get(evidence.evidence_ref_id);
    if (prior && canonicalJson(prior) !== canonicalJson(evidence)) {
      throw new Error('Explanation evidence ID had conflicting content');
    }
    this.#items.set(evidence.evidence_ref_id, prior ?? evidence);
    return prior ?? evidence;
  }

  values(): ExplanationEvidence[] {
    return [...this.#items.values()]
      .sort((left, right) => compareText(left.evidence_ref_id, right.evidence_ref_id));
  }
}

function assertCanonicalParents(input: {
  normalization: NormalizationArtifact;
  trace_artifact: TraceArtifact;
  observation_artifact: ObservationArtifact;
}): void {
  if (!Value.Check(NormalizationArtifactSchema, input.normalization)
    || !Value.Check(TraceArtifactSchema, input.trace_artifact)
    || !Value.Check(ObservationArtifactSchema, input.observation_artifact)) {
    throw new Error('Explanation input failed a parent public contract');
  }
  const { input_sha256: normalizationHash, ...normalizationBody } = input.normalization;
  if (contentSha256(normalizationBody) !== normalizationHash) {
    throw new Error('Explanation normalization hash did not match canonical content');
  }
  if (canonicalJson(buildTraceArtifact(input.normalization))
    !== canonicalJson(input.trace_artifact)) {
    throw new Error('Explanation trace artifact did not match rebuilt normalization');
  }
  const { semantic_sha256: observationHash, ...observationBody } = input.observation_artifact;
  const { semantic_sha256: signalsHash, ...signalsBody } = input.observation_artifact.signals;
  const { semantic_sha256: networkHash, ...networkBody } = input.observation_artifact.network_snapshot;
  if (contentSha256(observationBody) !== observationHash
    || contentSha256(signalsBody) !== signalsHash
    || contentSha256(networkBody) !== networkHash) {
    throw new Error('Explanation observation artifact hash did not match canonical content');
  }
  if (input.normalization.attempt_id !== input.observation_artifact.attempt_id
    || input.normalization.input_sha256
      !== input.observation_artifact.signals.normalization_input_sha256
    || input.normalization.input_sha256
      !== input.observation_artifact.network_snapshot.normalization_input_sha256
    || input.normalization.capability_contract_sha256
      !== input.observation_artifact.signals.capability_contract_sha256
    || input.normalization.coverage_contract_sha256
      !== input.observation_artifact.signals.coverage_contract_sha256
    || input.trace_artifact.normalization_input_sha256 !== input.normalization.input_sha256) {
    throw new Error('Explanation parent artifacts did not share one evidence boundary');
  }
}

function windowSubject(
  observationArtifact: ObservationArtifact,
  windowKind: 'current' | 'previous',
): Extract<ExplanationSubject, { kind: 'network_window' }> {
  const window = observationArtifact.signals.windows[windowKind];
  return {
    kind: 'network_window',
    window_id: stableId('window_', 'aan-tv/explanation-window/v1', window),
    window_kind: windowKind,
    start: window.start,
    end: window.end,
  };
}

function captureWindowEvidence(
  catalog: EvidenceCatalog,
  observationArtifact: ObservationArtifact,
  windowKind: 'current' | 'previous',
): Extract<ExplanationEvidence, { kind: 'capture_window' }> {
  const subject = windowSubject(observationArtifact, windowKind);
  return catalog.add({
    kind: 'capture_window',
    window_id: subject.window_id,
    window_kind: subject.window_kind,
    start: subject.start,
    end: subject.end,
    duration_ms: 1_209_600_000,
    interval_semantics: 'half_open',
  }) as Extract<ExplanationEvidence, { kind: 'capture_window' }>;
}

function methodEvidence(
  catalog: EvidenceCatalog,
  methodName: 'trace' | 'observation' | 'explanation',
  methodVersion: 'trace-v1' | 'observation-v1' | 'explanation-v1',
  methodConfigSha256: string,
): Extract<ExplanationEvidence, { kind: 'method' }> {
  return catalog.add({
    kind: 'method',
    method_name: methodName,
    method_version: methodVersion,
    method_config_sha256: methodConfigSha256,
  }) as Extract<ExplanationEvidence, { kind: 'method' }>;
}

function capabilityEvidence(
  catalog: EvidenceCatalog,
  capabilityContractSha256: string,
  capabilityKey: Extract<ExplanationEvidence, { kind: 'capability' }>['capability_key'],
  state: Extract<ExplanationEvidence, { kind: 'capability' }>['state'],
  reasonCode: string,
): Extract<ExplanationEvidence, { kind: 'capability' }> {
  return catalog.add({
    kind: 'capability',
    capability_contract_sha256: capabilityContractSha256,
    capability_key: capabilityKey,
    state,
    reason_code: reasonCode,
  }) as Extract<ExplanationEvidence, { kind: 'capability' }>;
}

function observationEvidence(
  catalog: EvidenceCatalog,
  observation: NormalizedObservation,
): Extract<ExplanationEvidence, { kind: 'observation' }> {
  return catalog.add({
    kind: 'observation',
    observation_id: observation.observation_id,
    observation_fact_sha256: observation.observation_fact_sha256,
    window_kind: observation.window_kind,
    observed_at: observation.event.timestamp_iso,
    raw_locator: observation.evidence,
  }) as Extract<ExplanationEvidence, { kind: 'observation' }>;
}

function registryEvidence(
  catalog: EvidenceCatalog,
  identity: NormalizedObservation['caller'] | NormalizedObservation['callee'],
): Extract<ExplanationEvidence, { kind: 'registry_declaration' }> | null {
  if (identity.state !== 'registry_application') return null;
  return catalog.add({
    kind: 'registry_declaration',
    program_id: identity.declaration.program_id,
    declared_owner: identity.declaration.declared_owner,
    declared_handle: identity.declaration.declared_handle,
    raw_locator: identity.declaration.evidence,
  }) as Extract<ExplanationEvidence, { kind: 'registry_declaration' }>;
}

function explanationActor(
  graphActor: GraphActorReference,
  registryByAddress: ReadonlyMap<string, Extract<ExplanationEvidence, {
    kind: 'registry_declaration';
  }>>,
): ExplanationActor {
  const declaration = registryByAddress.get(graphActor.address) ?? null;
  if ((graphActor.declared_label === null) !== (declaration === null)
    || (declaration !== null && graphActor.declared_label !== declaration.declared_handle)) {
    throw new Error('Explanation actor label did not match captured registry evidence');
  }
  return {
    actor_node_id: graphActor.actor_node_id,
    address: graphActor.address,
    identity_state: graphActor.identity_state,
    declared_label: declaration === null
      ? null
      : {
          value: declaration.declared_handle,
          basis: 'captured_registry_declaration',
          evidence_ref_id: declaration.evidence_ref_id,
        },
  };
}

function actorEvidenceIds(actor: ExplanationActor): string[] {
  return actor.declared_label === null ? [] : [actor.declared_label.evidence_ref_id];
}

function traceEvidenceCatalog(input: {
  catalog: EvidenceCatalog;
  trace: Trace;
  normalization: NormalizationArtifact;
}): {
  analysis: TraceGraphAnalysis;
  observationsById: Map<string, NormalizedObservation>;
  registryByAddress: Map<string, Extract<ExplanationEvidence, { kind: 'registry_declaration' }>>;
  evidenceByObservation: Map<string, Extract<ExplanationEvidence, { kind: 'observation' }>>;
  nodeEvidenceById: Map<string, Extract<ExplanationEvidence, { kind: 'trace_node' }>>;
  edgeEvidenceById: Map<string, Extract<ExplanationEvidence, { kind: 'trace_edge' }>>;
  traceEvidence: Extract<ExplanationEvidence, { kind: 'trace' }>;
} {
  const observationsById = new Map(
    input.normalization.observations.map((observation) => [observation.observation_id, observation]),
  );
  const analysis = analyzeTraceGraph(input.trace, input.normalization.observations);
  const registryByAddress = new Map<string, Extract<ExplanationEvidence, {
    kind: 'registry_declaration';
  }>>();
  const evidenceByObservation = new Map<string, Extract<ExplanationEvidence, {
    kind: 'observation';
  }>>();
  for (const observationId of input.trace.observation_ids) {
    const observation = observationsById.get(observationId)!;
    evidenceByObservation.set(observationId, observationEvidence(input.catalog, observation));
    for (const identity of [observation.caller, observation.callee]) {
      const evidence = registryEvidence(input.catalog, identity);
      if (evidence) registryByAddress.set(evidence.program_id, evidence);
    }
  }
  const traceEvidence = input.catalog.add({
    kind: 'trace',
    trace_id: input.trace.trace_id,
    trace_sha256: input.trace.trace_sha256,
    trace_kind: input.trace.kind,
    window_kind: input.trace.window_kind,
  }) as Extract<ExplanationEvidence, { kind: 'trace' }>;
  const nodeEvidenceById = new Map<string, Extract<ExplanationEvidence, {
    kind: 'trace_node';
  }>>();
  for (const node of input.trace.nodes) {
    const evidence = node.node_kind === 'actor'
      ? input.catalog.add({
          kind: 'trace_node',
          trace_id: input.trace.trace_id,
          trace_sha256: input.trace.trace_sha256,
          node_id: node.node_id,
          node_kind: 'actor',
          address: node.address,
          observation_id: null,
        })
      : input.catalog.add({
          kind: 'trace_node',
          trace_id: input.trace.trace_id,
          trace_sha256: input.trace.trace_sha256,
          node_id: node.node_id,
          node_kind: 'message_observation',
          address: null,
          observation_id: node.observation_id,
        });
    nodeEvidenceById.set(node.node_id, evidence as Extract<ExplanationEvidence, {
      kind: 'trace_node';
    }>);
  }
  const edgeEvidenceById = new Map<string, Extract<ExplanationEvidence, {
    kind: 'trace_edge';
  }>>();
  for (const edge of input.trace.edges) {
    const evidence = input.catalog.add({
      kind: 'trace_edge',
      trace_id: input.trace.trace_id,
      trace_sha256: input.trace.trace_sha256,
      edge_id: edge.edge_id,
      edge_class: edge.edge_class,
      relationship: edge.relationship,
    } as Parameters<typeof buildExplanationEvidence>[0]);
    edgeEvidenceById.set(edge.edge_id, evidence as Extract<ExplanationEvidence, {
      kind: 'trace_edge';
    }>);
  }
  return {
    analysis,
    observationsById,
    registryByAddress,
    evidenceByObservation,
    nodeEvidenceById,
    edgeEvidenceById,
    traceEvidence,
  };
}

function limitationMap(
  limitations: readonly ExplanationLimitation[],
): Map<ExplanationLimitation['code'], ExplanationLimitation> {
  return new Map(limitations.map((limitation) => [limitation.code, limitation]));
}

function requiredLimitationIds(
  limitations: ReadonlyMap<ExplanationLimitation['code'], ExplanationLimitation>,
  codes: readonly ExplanationLimitation['code'][],
): string[] {
  return codes.map((code) => {
    const limitation = limitations.get(code);
    if (!limitation) throw new Error('Missing explanation limitation: ' + code);
    return limitation.limitation_id;
  });
}

function evidenceIdsForObservations(
  ids: readonly string[],
  evidenceByObservation: ReadonlyMap<string, Extract<ExplanationEvidence, {
    kind: 'observation';
  }>>,
): string[] {
  return ids.map((id) => {
    const evidence = evidenceByObservation.get(id);
    if (!evidence) throw new Error('Missing explanation observation evidence: ' + id);
    return evidence.evidence_ref_id;
  });
}

function buildExplanation(
  subject: ExplanationSubject,
  catalog: EvidenceCatalog,
  limitations: readonly ExplanationLimitation[],
  claims: readonly ExplanationClaim[],
): Explanation {
  const evidenceCatalog = catalog.values();
  const sortedLimitations = [...limitations]
    .sort((left, right) => compareText(left.limitation_id, right.limitation_id));
  const sortedClaims = [...claims].sort(compareExplanationClaims);
  const views = renderExplanationViews({ subject_kind: subject.kind, claims: sortedClaims });
  const identity = {
    subject,
    evidence_catalog: evidenceCatalog,
    limitations: sortedLimitations,
    claims: sortedClaims,
  };
  const withoutHash = {
    explanation_id: stableId('explanation_', 'aan-tv/explanation/v1', identity),
    ...identity,
    views,
  };
  const explanation = {
    ...withoutHash,
    explanation_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(ExplanationSchema, explanation)) {
    throw new Error('Constructed explanation failed its public contract');
  }
  return explanation as Explanation;
}

function traceExplanation(input: {
  normalization: NormalizationArtifact;
  traceArtifact: TraceArtifact;
  observationArtifact: ObservationArtifact;
  trace: Trace;
}): Explanation {
  const catalog = new EvidenceCatalog();
  const source = traceEvidenceCatalog({
    catalog,
    trace: input.trace,
    normalization: input.normalization,
  });
  const window = captureWindowEvidence(catalog, input.observationArtifact, input.trace.window_kind);
  const traceMethod = methodEvidence(
    catalog,
    'trace',
    'trace-v1',
    contentSha256({
      trace_method_version: input.traceArtifact.trace_method_version,
      context_method: input.traceArtifact.context_method,
    }),
  );
  const explanationMethod = methodEvidence(
    catalog,
    'explanation',
    'explanation-v1',
    explanationMethodContractSha256,
  );
  const firstObservation = source.observationsById.get(input.trace.observation_ids[0]!)!;
  const queued = capabilityEvidence(
    catalog,
    input.normalization.capability_contract_sha256,
    'interaction.queued_edge',
    'available',
    'captured_queued_message_projection',
  );
  const unavailableCapabilities = [
    ['payload', 'interaction.payload'],
    ['reply_reference', 'interaction.reply_reference'],
    ['outcome', 'interaction.outcome'],
    ['causality', 'interaction.causality'],
    ['method', 'interaction.method'],
    ['value_paid_raw', 'interaction.value'],
  ] as const;
  const capabilities = new Map<string, Extract<ExplanationEvidence, { kind: 'capability' }>>();
  for (const [field, key] of unavailableCapabilities) {
    const capability = firstObservation.capabilities[field];
    capabilities.set(key, capabilityEvidence(
      catalog,
      input.normalization.capability_contract_sha256,
      key,
      capability.state,
      capability.reason_code,
    ));
  }
  const limitationValues = [
    buildExplanationLimitation('queued_projection_not_execution', [queued.evidence_ref_id]),
    buildExplanationLimitation('outcome_not_exposed', [capabilities.get('interaction.outcome')!.evidence_ref_id]),
    buildExplanationLimitation('reply_reference_not_exposed', [capabilities.get('interaction.reply_reference')!.evidence_ref_id]),
    buildExplanationLimitation('causality_not_exposed', [capabilities.get('interaction.causality')!.evidence_ref_id]),
    buildExplanationLimitation('payload_not_exposed', [capabilities.get('interaction.payload')!.evidence_ref_id]),
    buildExplanationLimitation('method_not_populated', [capabilities.get('interaction.method')!.evidence_ref_id]),
    buildExplanationLimitation('value_not_populated', [capabilities.get('interaction.value')!.evidence_ref_id]),
    buildExplanationLimitation('window_bounded', [window.evidence_ref_id]),
  ];
  if (source.analysis.context_grouping.grouping_state === 'method_grouped') {
    limitationValues.push(buildExplanationLimitation(
      'context_grouping_not_lineage',
      [source.traceEvidence.evidence_ref_id, traceMethod.evidence_ref_id],
    ));
  }
  if (source.analysis.unknown_participants.length > 0) {
    limitationValues.push(buildExplanationLimitation(
      'participant_declaration_absent',
      source.analysis.unknown_participants.map(
        (unknown) => source.nodeEvidenceById.get(unknown.actor.actor_node_id)!.evidence_ref_id,
      ),
    ));
  }
  if (source.analysis.same_declared_owner_observations.length > 0) {
    const registryRefs = source.analysis.same_declared_owner_observations.flatMap((fact) => [
      source.registryByAddress.get(fact.source.address)!.evidence_ref_id,
      source.registryByAddress.get(fact.target.address)!.evidence_ref_id,
    ]);
    limitationValues.push(buildExplanationLimitation(
      'declared_owner_relation_only',
      registryRefs,
    ));
  }
  const limitations = limitationMap(limitationValues);
  const claims: ExplanationClaim[] = [];
  claims.push(buildExplanationClaim({
    kind: 'trace_overview',
    facts: {
      trace_id: input.trace.trace_id,
      trace_kind: input.trace.kind,
      window_kind: input.trace.window_kind,
      observation_count: input.trace.observation_count,
      actor_count: input.trace.nodes.filter((node) => node.node_kind === 'actor').length,
      observed_edge_count: input.trace.edges.filter((edge) => edge.edge_class === 'observed').length,
      context_edge_count: input.trace.edges.filter((edge) => edge.edge_class === 'context').length,
      verified_edge_count: input.trace.edges.filter((edge) => edge.edge_class === 'verified').length,
    },
    evidence_ref_ids: [
      source.traceEvidence.evidence_ref_id,
      traceMethod.evidence_ref_id,
      explanationMethod.evidence_ref_id,
      window.evidence_ref_id,
    ],
    limitation_ids: requiredLimitationIds(limitations, [
      'queued_projection_not_execution',
      'outcome_not_exposed',
      'reply_reference_not_exposed',
      'causality_not_exposed',
      'window_bounded',
    ]),
  }));
  for (const entry of source.analysis.timeline) {
    const sourceActor = explanationActor(entry.source, source.registryByAddress);
    const targetActor = explanationActor(entry.target, source.registryByAddress);
    const observedEdges = input.trace.edges.filter((edge) => (
      edge.edge_class === 'observed' && edge.observation_id === entry.observation_id
    ));
    claims.push(buildExplanationClaim({
      kind: 'queued_observation',
      facts: {
        observation_id: entry.observation_id,
        message_node_id: entry.message_node_id,
        observed_at: entry.timestamp_iso,
        source: sourceActor,
        target: targetActor,
      },
      evidence_ref_ids: [
        source.evidenceByObservation.get(entry.observation_id)!.evidence_ref_id,
        source.nodeEvidenceById.get(entry.source.actor_node_id)!.evidence_ref_id,
        source.nodeEvidenceById.get(entry.message_node_id)!.evidence_ref_id,
        source.nodeEvidenceById.get(entry.target.actor_node_id)!.evidence_ref_id,
        ...observedEdges.map((edge) => source.edgeEvidenceById.get(edge.edge_id)!.evidence_ref_id),
        ...actorEvidenceIds(sourceActor),
        ...actorEvidenceIds(targetActor),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'queued_projection_not_execution',
        'outcome_not_exposed',
        'reply_reference_not_exposed',
        'causality_not_exposed',
        'payload_not_exposed',
        'method_not_populated',
        'value_not_populated',
      ]),
    }));
  }
  for (const fact of source.analysis.fan_out) {
    const sourceActor = explanationActor(fact.source, source.registryByAddress);
    const targets = fact.targets.map((actor) => explanationActor(actor, source.registryByAddress));
    claims.push(buildExplanationClaim({
      kind: 'fan_out',
      facts: { ...fact, source: sourceActor, targets },
      evidence_ref_ids: [
        source.traceEvidence.evidence_ref_id,
        ...evidenceIdsForObservations(fact.observation_ids, source.evidenceByObservation),
        ...actorEvidenceIds(sourceActor),
        ...targets.flatMap(actorEvidenceIds),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'queued_projection_not_execution', 'outcome_not_exposed',
      ]),
    }));
  }
  for (const fact of source.analysis.fan_in) {
    const targetActor = explanationActor(fact.target, source.registryByAddress);
    const sources = fact.sources.map((actor) => explanationActor(actor, source.registryByAddress));
    claims.push(buildExplanationClaim({
      kind: 'fan_in',
      facts: { ...fact, target: targetActor, sources },
      evidence_ref_ids: [
        source.traceEvidence.evidence_ref_id,
        ...evidenceIdsForObservations(fact.observation_ids, source.evidenceByObservation),
        ...actorEvidenceIds(targetActor),
        ...sources.flatMap(actorEvidenceIds),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'queued_projection_not_execution', 'outcome_not_exposed',
      ]),
    }));
  }
  for (const fact of source.analysis.directed_cycle_witnesses) {
    claims.push(buildExplanationClaim({
      kind: 'directed_cycle_witness',
      facts: fact,
      evidence_ref_ids: [
        source.traceEvidence.evidence_ref_id,
        ...evidenceIdsForObservations(fact.observation_ids, source.evidenceByObservation),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'causality_not_exposed', 'outcome_not_exposed',
      ]),
    }));
  }
  for (const fact of source.analysis.repeated_directed_pairs) {
    const sourceActor = explanationActor(fact.source, source.registryByAddress);
    const targetActor = explanationActor(fact.target, source.registryByAddress);
    claims.push(buildExplanationClaim({
      kind: 'repeated_directed_pair',
      facts: { ...fact, source: sourceActor, target: targetActor },
      evidence_ref_ids: [
        ...evidenceIdsForObservations(fact.observation_ids, source.evidenceByObservation),
        ...actorEvidenceIds(sourceActor),
        ...actorEvidenceIds(targetActor),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'causality_not_exposed', 'outcome_not_exposed',
      ]),
    }));
  }
  for (const fact of source.analysis.unknown_participants) {
    const actor = explanationActor(fact.actor, source.registryByAddress);
    claims.push(buildExplanationClaim({
      kind: 'unknown_participant',
      facts: { ...fact, actor },
      evidence_ref_ids: [
        source.nodeEvidenceById.get(fact.actor.actor_node_id)!.evidence_ref_id,
        ...evidenceIdsForObservations(fact.observation_ids, source.evidenceByObservation),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'participant_declaration_absent', 'queued_projection_not_execution',
      ]),
    }));
  }
  const contextEvidence = input.trace.edges
    .filter((edge) => edge.edge_class === 'context')
    .map((edge) => source.edgeEvidenceById.get(edge.edge_id)!.evidence_ref_id);
  claims.push(buildExplanationClaim({
    kind: 'context_grouping',
    facts: source.analysis.context_grouping,
    evidence_ref_ids: [
      source.traceEvidence.evidence_ref_id,
      traceMethod.evidence_ref_id,
      ...contextEvidence,
      ...evidenceIdsForObservations(input.trace.observation_ids, source.evidenceByObservation),
    ],
    limitation_ids: requiredLimitationIds(
      limitations,
      source.analysis.context_grouping.grouping_state === 'method_grouped'
        ? ['context_grouping_not_lineage', 'causality_not_exposed']
        : ['causality_not_exposed', 'window_bounded'],
    ),
  }));
  for (const fact of source.analysis.same_declared_owner_observations) {
    const sourceActor = explanationActor(fact.source, source.registryByAddress);
    const targetActor = explanationActor(fact.target, source.registryByAddress);
    claims.push(buildExplanationClaim({
      kind: 'same_declared_owner',
      facts: { ...fact, source: sourceActor, target: targetActor },
      evidence_ref_ids: [
        source.evidenceByObservation.get(fact.observation_id)!.evidence_ref_id,
        ...actorEvidenceIds(sourceActor),
        ...actorEvidenceIds(targetActor),
      ],
      limitation_ids: requiredLimitationIds(limitations, [
        'declared_owner_relation_only', 'queued_projection_not_execution',
      ]),
    }));
  }
  return buildExplanation(
    {
      kind: 'trace',
      trace_id: input.trace.trace_id,
      trace_sha256: input.trace.trace_sha256,
      trace_kind: input.trace.kind,
      window_kind: input.trace.window_kind,
    },
    catalog,
    [...limitations.values()],
    claims,
  );
}

function rawWindowSignal(
  artifact: ObservationArtifact,
  family: 'activity' | 'connectivity' | 'expression',
  metric: string,
  windowKind: 'current' | 'previous',
): SignalRecord {
  const matches = artifact.signals.signals.filter((signal) => (
    signal.family === family
    && signal.metric === metric
    && signal.window_kind === windowKind
    && signal.lens.kind === 'raw'
  ));
  if (matches.length !== 1) {
    throw new Error('Explanation requires one raw signal: '
      + [family, metric, windowKind].join('/'));
  }
  return matches[0]!;
}

function signalEvidence(
  catalog: EvidenceCatalog,
  signal: SignalRecord,
): Extract<ExplanationEvidence, { kind: 'signal' }> {
  if (signal.state === 'measured'
    && (signal.family === 'activity' || signal.family === 'connectivity')
    && signal.measure.kind === 'count') {
    return catalog.add({
      kind: 'signal',
      signal_observation_id: signal.signal_observation_id,
      signal_sha256: signal.signal_sha256,
      family: signal.family,
      metric: signal.metric as Extract<ExplanationEvidence, { kind: 'signal' }>['metric'],
      window_kind: signal.window_kind as 'current' | 'previous',
      state: 'measured',
      value: signal.measure.value,
      reason_code: null,
    } as Parameters<typeof buildExplanationEvidence>[0]) as Extract<ExplanationEvidence, {
      kind: 'signal';
    }>;
  }
  if (signal.state === 'unavailable'
    && signal.family === 'expression'
    && signal.measure.kind === 'unavailable'
    && canonicalJson(signal.reason_codes)
      === canonicalJson(['expression_source_not_in_capture_contract'])) {
    return catalog.add({
      kind: 'signal',
      signal_observation_id: signal.signal_observation_id,
      signal_sha256: signal.signal_sha256,
      family: 'expression',
      metric: signal.metric,
      window_kind: signal.window_kind,
      state: 'unavailable',
      value: null,
      reason_code: 'expression_source_not_in_capture_contract',
    }) as Extract<ExplanationEvidence, { kind: 'signal' }>;
  }
  throw new Error('Signal was outside the explanation evidence contract');
}

function measuredCount(signal: SignalRecord): number {
  if (signal.state !== 'measured' || signal.measure.kind !== 'count') {
    throw new Error('Explanation expected a measured count signal');
  }
  return signal.measure.value;
}

function networkWindowExplanation(input: {
  normalization: NormalizationArtifact;
  observationArtifact: ObservationArtifact;
  windowKind: 'current' | 'previous';
}): Explanation {
  const catalog = new EvidenceCatalog();
  const subject = windowSubject(input.observationArtifact, input.windowKind);
  const subjectFacts = {
    window_id: subject.window_id,
    window_kind: subject.window_kind,
    start: subject.start,
    end: subject.end,
  };
  const window = captureWindowEvidence(catalog, input.observationArtifact, input.windowKind);
  const observationMethod = methodEvidence(
    catalog,
    'observation',
    'observation-v1',
    input.observationArtifact.signals.method_config_sha256,
  );
  const explanationMethod = methodEvidence(
    catalog,
    'explanation',
    'explanation-v1',
    explanationMethodContractSha256,
  );
  const queuedSignal = rawWindowSignal(
    input.observationArtifact, 'activity', 'queued_message_observations', input.windowKind,
  );
  const participantsSignal = rawWindowSignal(
    input.observationArtifact, 'activity', 'registered_application_participants', input.windowKind,
  );
  const pairsSignal = rawWindowSignal(
    input.observationArtifact, 'connectivity', 'distinct_directed_application_pairs', input.windowKind,
  );
  const componentsSignal = rawWindowSignal(
    input.observationArtifact, 'connectivity', 'weak_component_count', input.windowKind,
  );
  const largestSignal = rawWindowSignal(
    input.observationArtifact, 'connectivity', 'largest_weak_component_size', input.windowKind,
  );
  const componentParticipantsSignal = rawWindowSignal(
    input.observationArtifact, 'connectivity', 'participating_registered_applications', input.windowKind,
  );
  const signalEvidenceValues = [
    queuedSignal,
    participantsSignal,
    pairsSignal,
    componentsSignal,
    largestSignal,
  ].map((signal) => signalEvidence(catalog, signal));
  const components = analyzeWindowComponents(input.normalization.observations, input.windowKind);
  const windowObservations = input.normalization.observations.filter(
    (observation) => observation.window_kind === input.windowKind,
  );
  const registeredParticipants = new Set<string>();
  const directedPairs = new Set<string>();
  for (const observation of windowObservations) {
    const caller = observation.caller.state === 'registry_application'
      ? observation.caller.canonical_address
      : null;
    const callee = observation.callee.state === 'registry_application'
      ? observation.callee.canonical_address
      : null;
    if (caller !== null) registeredParticipants.add(caller);
    if (callee !== null) registeredParticipants.add(callee);
    if (caller !== null && callee !== null) directedPairs.add(caller + '\0' + callee);
  }
  const componentObservationEvidence = components.qualifying_observation_ids.map((observationId) => {
    const observation = input.normalization.observations.find(
      (item) => item.observation_id === observationId,
    );
    if (!observation) {
      throw new Error('Window component analysis referenced a missing observation');
    }
    return observationEvidence(catalog, observation);
  });
  const componentApplications = new Set(
    components.weak_components.flatMap((component) => component.application_ids),
  );
  const largestComponent = Math.max(
    0,
    ...components.weak_components.map((component) => component.application_ids.length),
  );
  if (measuredCount(componentsSignal) !== components.weak_component_count
    || measuredCount(largestSignal) !== largestComponent
    || measuredCount(componentParticipantsSignal) !== componentApplications.size
    || measuredCount(queuedSignal) !== windowObservations.length
    || measuredCount(participantsSignal) !== registeredParticipants.size
    || measuredCount(pairsSignal) !== directedPairs.size) {
    throw new Error('Explanation graph analysis did not match observation signals');
  }
  const windowBounded = buildExplanationLimitation('window_bounded', [window.evidence_ref_id]);
  const quietWindow = buildExplanationLimitation(
    'quiet_window_not_all_time_inactivity',
    [window.evidence_ref_id, signalEvidenceValues[0]!.evidence_ref_id],
  );
  const weakConnectivity = buildExplanationLimitation(
    'weak_connectivity_only',
    [
      window.evidence_ref_id,
      signalEvidenceValues[3]!.evidence_ref_id,
      signalEvidenceValues[4]!.evidence_ref_id,
    ],
  );
  const limitationValues = [windowBounded, weakConnectivity];
  const claims: ExplanationClaim[] = [buildExplanationClaim({
    kind: 'window_summary',
    facts: {
      ...subjectFacts,
      queued_message_observation_count: measuredCount(queuedSignal),
      registered_application_participant_count: measuredCount(participantsSignal),
      distinct_directed_application_pair_count: measuredCount(pairsSignal),
    },
    evidence_ref_ids: [
      window.evidence_ref_id,
      observationMethod.evidence_ref_id,
      explanationMethod.evidence_ref_id,
      ...signalEvidenceValues.slice(0, 3).map((evidence) => evidence.evidence_ref_id),
    ],
    limitation_ids: [windowBounded.limitation_id],
  })];
  if (measuredCount(queuedSignal) === 0) {
    limitationValues.push(quietWindow);
    claims.push(buildExplanationClaim({
      kind: 'quiet_window',
      facts: {
        ...subjectFacts,
        queued_message_observation_count: 0,
        measurement_state: 'measured_zero',
      },
      evidence_ref_ids: [window.evidence_ref_id, signalEvidenceValues[0]!.evidence_ref_id],
      limitation_ids: [windowBounded.limitation_id, quietWindow.limitation_id],
    }));
  }
  claims.push(buildExplanationClaim({
    kind: 'weak_components',
    facts: {
      ...subjectFacts,
      component_count: components.weak_component_count,
      largest_component_size: largestComponent,
      participating_application_count: componentApplications.size,
      components: components.weak_components,
    },
    evidence_ref_ids: [
      window.evidence_ref_id,
      ...signalEvidenceValues.slice(3).map((evidence) => evidence.evidence_ref_id),
      ...componentObservationEvidence.map((evidence) => evidence.evidence_ref_id),
    ],
    limitation_ids: [windowBounded.limitation_id, weakConnectivity.limitation_id],
  }));
  const expressionMetrics = [
    'registry_profile_update_events',
    'identity_card_expression_events',
    'chat_messages',
    'board_announcements',
    'review_expression_events',
    'distinct_expressing_applications',
  ] as const;
  for (const metric of expressionMetrics) {
    const signal = rawWindowSignal(
      input.observationArtifact, 'expression', metric, input.windowKind,
    );
    const evidence = signalEvidence(catalog, signal);
    const limitation = buildExplanationLimitation(
      'expression_source_not_captured',
      [evidence.evidence_ref_id],
    );
    limitationValues.push(limitation);
    claims.push(buildExplanationClaim({
      kind: 'expression_unavailable',
      facts: {
        ...subjectFacts,
        metric,
        state: 'unavailable',
        value: null,
        reason_code: 'expression_source_not_in_capture_contract',
      },
      evidence_ref_ids: [window.evidence_ref_id, evidence.evidence_ref_id],
      limitation_ids: [windowBounded.limitation_id, limitation.limitation_id],
    }));
  }
  return buildExplanation(subject, catalog, limitationValues, claims);
}

function subjectKey(explanation: Explanation): string {
  return explanation.subject.kind === 'trace'
    ? 'trace:' + explanation.subject.trace_id
    : 'network_window:' + explanation.subject.window_kind + ':' + explanation.subject.window_id;
}

export function buildExplanationArtifact(input: {
  normalization: NormalizationArtifact;
  trace_artifact: TraceArtifact;
  observation_artifact: ObservationArtifact;
}): ExplanationArtifact {
  assertCanonicalParents(input);
  const explanations = [
    ...input.trace_artifact.traces.map((trace) => traceExplanation({
      normalization: input.normalization,
      traceArtifact: input.trace_artifact,
      observationArtifact: input.observation_artifact,
      trace,
    })),
    networkWindowExplanation({
      normalization: input.normalization,
      observationArtifact: input.observation_artifact,
      windowKind: 'current',
    }),
    networkWindowExplanation({
      normalization: input.normalization,
      observationArtifact: input.observation_artifact,
      windowKind: 'previous',
    }),
  ].sort((left, right) => compareText(subjectKey(left), subjectKey(right)));
  const explanationInputSha256 = contentSha256({
    method_config_sha256: explanationMethodContractSha256,
    normalization_input_sha256: input.normalization.input_sha256,
    trace_semantic_sha256: input.trace_artifact.semantic_sha256,
    observation_semantic_sha256: input.observation_artifact.semantic_sha256,
    capability_contract_sha256: input.normalization.capability_contract_sha256,
    coverage_contract_sha256: input.normalization.coverage_contract_sha256,
  });
  const withoutHash = {
    schema_version: 1 as const,
    explanation_method_version: 'explanation-v1' as const,
    method_config_sha256: explanationMethodContractSha256,
    attempt_id: input.normalization.attempt_id,
    normalization_input_sha256: input.normalization.input_sha256,
    trace_semantic_sha256: input.trace_artifact.semantic_sha256,
    observation_semantic_sha256: input.observation_artifact.semantic_sha256,
    capability_contract_sha256: input.normalization.capability_contract_sha256,
    coverage_contract_sha256: input.normalization.coverage_contract_sha256,
    explanation_input_sha256: explanationInputSha256,
    explanations,
  };
  const artifact = {
    ...withoutHash,
    semantic_sha256: contentSha256(withoutHash),
  };
  if (!Value.Check(ExplanationArtifactSchema, artifact)) {
    throw new Error('Explanation artifact failed its public contract');
  }
  return artifact as ExplanationArtifact;
}
