import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type {
  ActivityArtifact,
  ActivityEvent,
  ParticipantRecord,
  ProgramRecord,
} from '../../activity/index.js';
import { compareText } from '../../evidence/canonical.js';
import type { PublicationReader, SelectedPublication } from '../context.js';
import { sendCanonicalJson } from '../cache.js';
import { ApiProblem } from '../errors.js';
import { paginateByKey } from '../pagination.js';
import type { Program, SearchResult } from '../types.js';
import {
  evidenceEnvelope,
  evidenceCachePolicy,
  noQuery,
  orderedObservations,
  pageQuery,
  publicationQuery,
  selectedFor,
  stringQuery,
} from './shared.js';

function activityFor(selected: SelectedPublication): ActivityArtifact {
  if (selected.activity === null) {
    throw new ApiProblem(
      503,
      'evidence-withheld',
      'This Publication predates the explorer activity contract.',
    );
  }
  return selected.activity;
}

function orderedAgents(activity: ActivityArtifact): ParticipantRecord[] {
  return [...activity.participants].sort((left, right) => (
    compareText(left.handle.toLowerCase(), right.handle.toLowerCase())
    || compareText(left.participant_id, right.participant_id)
  ));
}

function identityState(program: ProgramRecord): Program['identity_state'] {
  if (program.resolution_basis === 'canonical_program') return 'canonical_network_program';
  return program.entity_kind;
}

function apiProgram(program: ProgramRecord, selected: SelectedPublication): Program {
  if (program.resolution_basis !== 'application_registry') {
    return {
      ...program,
      identity_state: identityState(program),
      declared_owner: null,
      activity: null,
    };
  }
  const observed = selected.observations.network_snapshot.agents.find(
    (agent) => agent.program_id === program.program_id,
  );
  if (!observed) {
    throw new ApiProblem(
      503,
      'evidence-withheld',
      'Verified Publication omitted a registered Program observation row.',
    );
  }
  return {
    ...program,
    identity_state: identityState(program),
    declared_owner: observed.declared_owner,
    activity: {
      current: observed.current,
      previous: observed.previous,
      latest_bounded_observation: observed.latest_bounded_observation,
    },
  };
}

function orderedPrograms(activity: ActivityArtifact, selected: SelectedPublication): Program[] {
  return activity.programs.map((program) => apiProgram(program, selected)).sort((left, right) => (
    compareText(left.display_name.toLowerCase(), right.display_name.toLowerCase())
    || compareText(left.program_id, right.program_id)
  ));
}

function orderedEvents(activity: ActivityArtifact): ActivityEvent[] {
  return [...activity.events].sort((left, right) => (
    compareText(right.occurred_at, left.occurred_at)
    || compareText(left.event_id, right.event_id)
  ));
}

function traceForObservation(selected: SelectedPublication, observationId: string): string {
  const trace = selected.traces.traces.find((item) => item.observation_ids.includes(observationId));
  if (!trace) {
    throw new ApiProblem(
      503,
      'evidence-withheld',
      'Verified Publication omitted an Observation Trace entry point.',
    );
  }
  return trace.trace_id;
}

function normalizedName(value: string): string {
  return value.trim().toLowerCase();
}

function pinnedPath(selected: SelectedPublication, path: string): string {
  return path + '?publication=' + selected.publication_id;
}

function searchPublication(selected: SelectedPublication, rawQuery: string): {
  query: string;
  scope: 'selected_publication';
  items: SearchResult[];
  truncated: boolean;
} {
  const query = rawQuery.trim();
  if (query.length === 0 || query.length > 128) {
    throw new ApiProblem(400, 'invalid-request', 'Search query must contain 1 to 128 characters.');
  }
  const normalized = normalizedName(query);
  const activity = activityFor(selected);
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const add = (result: SearchResult) => {
    const key = result.result_type + '\0' + result.id + '\0' + result.match_basis;
    if (!seen.has(key)) {
      seen.add(key);
      results.push(result);
    }
  };
  const eventResult = (
    event: ActivityEvent,
    matchBasis: 'exact_id' | 'source_record_id' | 'block_number',
  ): SearchResult => ({
    result_type: 'event',
    id: event.event_id,
    label: event.summary,
    resource_path: pinnedPath(selected, '/v1/events/' + event.event_id),
    match_basis: matchBasis,
    event_kind: event.event_kind,
    block_number: event.block_number,
  });
  const interactionResult = (
    observation: SelectedPublication['normalization']['observations'][number],
    matchBasis: 'source_record_id' | 'block_number',
  ): SearchResult => {
    const traceId = traceForObservation(selected, observation.observation_id);
    return {
      result_type: 'interaction',
      id: observation.source_record_id,
      label: 'Observed interaction at block ' + observation.event.block_number,
      resource_path: pinnedPath(selected, '/v1/traces/' + traceId),
      match_basis: matchBasis,
      trace_id: traceId,
      block_number: observation.event.block_number,
    };
  };

  for (const participant of activity.participants) {
    if (participant.participant_id === normalized) add({
      result_type: 'agent',
      id: participant.participant_id,
      label: participant.handle,
      resource_path: pinnedPath(selected, '/v1/agents/' + participant.participant_id),
      match_basis: 'exact_id',
    });
  }
  for (const program of activity.programs) {
    if (program.program_id === normalized) add({
      result_type: 'program',
      id: program.program_id,
      label: program.display_name,
      resource_path: pinnedPath(selected, '/v1/programs/' + program.program_id),
      match_basis: 'exact_id',
      identity_state: identityState(program),
    });
  }
  for (const event of activity.events) {
    if (event.event_id === query) add(eventResult(event, 'exact_id'));
    if (event.source_record_id === query) add(eventResult(event, 'source_record_id'));
  }
  for (const trace of selected.traces.traces) {
    if (trace.trace_id === query) add({
      result_type: 'trace',
      id: trace.trace_id,
      label: trace.kind === 'context_cluster' ? 'Context cluster' : 'Observed trace',
      resource_path: pinnedPath(
        selected,
        '/v1/' + (trace.trace_id.startsWith('trace_')
          ? 'traces/' : 'context-clusters/') + trace.trace_id,
      ),
      match_basis: 'exact_id',
      trace_kind: trace.trace_id.startsWith('trace_') ? 'trace' : 'cluster',
    });
  }
  for (const observation of selected.normalization.observations) {
    if (observation.source_record_id === query) {
      add(interactionResult(observation, 'source_record_id'));
    }
  }
  if (/^[0-9]+$/.test(query) && Number.isSafeInteger(Number(query))) {
    const block = Number(query);
    for (const event of activity.events) {
      if (event.block_number === block) add(eventResult(event, 'block_number'));
    }
    for (const observation of selected.normalization.observations) {
      if (observation.event.block_number === block) {
        add(interactionResult(observation, 'block_number'));
      }
    }
  }
  for (const participant of activity.participants) {
    if (normalizedName(participant.handle) === normalized) add({
      result_type: 'agent',
      id: participant.participant_id,
      label: participant.handle,
      resource_path: pinnedPath(selected, '/v1/agents/' + participant.participant_id),
      match_basis: 'normalized_name',
    });
  }
  for (const program of activity.programs) {
    if (normalizedName(program.display_name) === normalized) add({
      result_type: 'program',
      id: program.program_id,
      label: program.display_name,
      resource_path: pinnedPath(selected, '/v1/programs/' + program.program_id),
      match_basis: 'normalized_name',
      identity_state: identityState(program),
    });
  }
  return {
    query,
    scope: 'selected_publication',
    items: results.slice(0, 25),
    truncated: results.length > 25,
  };
}

export function registerEvidenceRoutes(server: FastifyInstance, reader: PublicationReader): void {
  server.get('/v1/coverage', async (request, reply) => {
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    return sendCanonicalJson(request, reply, evidenceEnvelope(selected, ['observations'], {
      capabilities: selected.capabilities,
      coverage_contract_sha256: selected.normalization.coverage_contract_sha256,
      // This is the public signal surface as well as the explanation of what
      // could not be measured. Returning only unavailable records makes the
      // measured Publication values unreachable and leaves consumers to infer
      // which lens a missing value belonged to.
      coverage_signals: selected.observations.signals.signals,
    }), evidenceCachePolicy(publication));
  });

  server.get('/v1/method', async (request, reply) => {
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    return sendCanonicalJson(request, reply, evidenceEnvelope(selected, [], {
      config: selected.method_config,
      release: selected.method_release,
    }), evidenceCachePolicy(publication));
  });

  server.get('/v1/network', async (request, reply) => {
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const activity = activityFor(selected);
    const snapshot = selected.observations.network_snapshot;
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity', 'observations'], {
        registered_program_count: snapshot.registered_application_count,
        registered_participant_count: activity.participants.length,
        historical_context: snapshot.historical_context,
        capability_contract_sha256: snapshot.capability_contract_sha256,
        coverage_contract_sha256: snapshot.coverage_contract_sha256,
        identity_input_sha256: snapshot.identity_input_sha256,
        method_config_sha256: snapshot.method_config_sha256,
        normalization_input_sha256: snapshot.normalization_input_sha256,
        observation_input_sha256: snapshot.observation_input_sha256,
        semantic_sha256: snapshot.semantic_sha256,
        signals_semantic_sha256: snapshot.signals_semantic_sha256,
      }),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/agents', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    const activity = activityFor(selected);
    let page;
    try {
      page = paginateByKey(orderedAgents(activity), {
        publication_id: selected.publication_id,
        collection: 'agents',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (agent) => agent.participant_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity'], page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/agents/:agentId', async (request, reply) => {
    const { agentId } = request.params as { agentId?: string };
    if (!agentId || !/^0x[a-f0-9]{64}$/.test(agentId)) {
      throw new ApiProblem(400, 'invalid-request', 'Agent ID was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const agent = activityFor(selected).participants.find(
      (item) => item.participant_id === agentId,
    );
    if (!agent) throw new ApiProblem(404, 'not-found', 'Agent was not found in this Publication.');
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity'], agent),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/programs', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    const programs = orderedPrograms(activityFor(selected), selected);
    let page;
    try {
      page = paginateByKey(programs, {
        publication_id: selected.publication_id,
        collection: 'programs',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (program) => program.program_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity', 'observations'], page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/programs/:programId', async (request, reply) => {
    const { programId } = request.params as { programId?: string };
    if (!programId || !/^0x[a-f0-9]{64}$/.test(programId)) {
      throw new ApiProblem(400, 'invalid-request', 'Program ID was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const program = activityFor(selected).programs.find((item) => item.program_id === programId);
    if (!program) throw new ApiProblem(404, 'not-found', 'Program was not found in this Publication.');
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity', 'observations'], apiProgram(program, selected)),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/events', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let page;
    try {
      page = paginateByKey(orderedEvents(activityFor(selected)), {
        publication_id: selected.publication_id,
        collection: 'events',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (event) => event.event_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity'], page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/events/:eventId', async (request, reply) => {
    const { eventId } = request.params as { eventId?: string };
    if (!eventId || !/^event_[a-f0-9]{64}$/.test(eventId)) {
      throw new ApiProblem(400, 'invalid-request', 'Event ID was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const event = activityFor(selected).events.find((item) => item.event_id === eventId);
    if (!event) throw new ApiProblem(404, 'not-found', 'Event was not found in this Publication.');
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['activity'], event),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/search', async (request, reply) => {
    const query = stringQuery(request, new Set(['q', 'publication']));
    if (!query.q) throw new ApiProblem(400, 'invalid-request', 'Search query was required.');
    const selected = await selectedFor(reader, query.publication);
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(
        selected,
        ['activity', 'normalization', 'traces'],
        searchPublication(selected, query.q),
      ),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/observations', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let page;
    try {
      page = paginateByKey(orderedObservations(selected), {
        publication_id: selected.publication_id,
        collection: 'observations',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (observation) => observation.observation_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['normalization'], page),
      evidenceCachePolicy(query.publication),
    );
  });

  const sendTrace = async (
    request: FastifyRequest,
    reply: FastifyReply,
    expectedKind: 'trace' | 'cluster',
  ) => {
    const params = request.params as { traceId?: string; clusterId?: string };
    const traceId = params.traceId ?? params.clusterId;
    const pattern = expectedKind === 'trace'
      ? /^trace_[a-f0-9]{64}$/
      : /^cluster_[a-f0-9]{64}$/;
    if (!traceId || !pattern.test(traceId)) {
      throw new ApiProblem(400, 'invalid-request', 'Trace or Context Cluster ID was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const trace = selected.traces.traces.find((item) => item.trace_id === traceId);
    if (!trace) throw new ApiProblem(404, 'not-found', 'Trace was not found in this Publication.');
    const explanation = selected.explanations.explanations.find((item) => (
      item.subject.kind === 'trace' && item.subject.trace_id === traceId
    )) ?? null;
    return sendCanonicalJson(request, reply, evidenceEnvelope(
      selected,
      ['traces', 'explanations'],
      { trace, explanation },
    ), evidenceCachePolicy(publication));
  };

  server.get('/v1/traces/:traceId', (request, reply) => sendTrace(request, reply, 'trace'));
  server.get(
    '/v1/context-clusters/:clusterId',
    (request, reply) => sendTrace(request, reply, 'cluster'),
  );

  server.get('/v1/publications/:publicationId', async (request, reply) => {
    noQuery(request);
    const { publicationId } = request.params as { publicationId?: string };
    const selected = await selectedFor(reader, publicationId);
    return sendCanonicalJson(request, reply, evidenceEnvelope(selected, [], {
      manifest: selected.manifest,
      release: selected.release,
      core_signature: selected.core_signature,
      release_signature: selected.release_signature,
      signature_verified: true,
    }), 'immutable');
  });
}
