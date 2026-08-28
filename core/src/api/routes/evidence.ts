import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import { compareText } from '../../evidence/canonical.js';
import type { NetworkSnapshotAgent } from '../../observations/types.js';
import type { PublicationReader, SelectedPublication } from '../context.js';
import { sendCanonicalJson } from '../cache.js';
import { ApiProblem } from '../errors.js';
import { paginateByKey } from '../pagination.js';
import {
  evidenceEnvelope,
  evidenceCachePolicy,
  noQuery,
  orderedObservations,
  pageQuery,
  publicationQuery,
  selectedFor,
} from './shared.js';

function observedAt(agent: NetworkSnapshotAgent): string | null {
  return agent.latest_bounded_observation.observed_at;
}

function orderedAgents(selected: SelectedPublication): NetworkSnapshotAgent[] {
  return [...selected.observations.network_snapshot.agents].sort((left, right) => {
    const leftTime = observedAt(left);
    const rightTime = observedAt(right);
    if (leftTime !== rightTime) {
      if (leftTime === null) return 1;
      if (rightTime === null) return -1;
      return compareText(rightTime, leftTime);
    }
    return compareText(left.program_id, right.program_id);
  });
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
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['observations'], selected.observations.network_snapshot),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/agents', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let page;
    try {
      page = paginateByKey(orderedAgents(selected), {
        publication_id: selected.publication_id,
        collection: 'agents',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (agent) => agent.program_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['observations'], page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/agents/:programId', async (request, reply) => {
    const { programId } = request.params as { programId?: string };
    if (!programId || !/^0x[a-f0-9]{64}$/.test(programId)) {
      throw new ApiProblem(400, 'invalid-request', 'Program ID was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const agent = selected.observations.network_snapshot.agents.find(
      (item) => item.program_id === programId,
    );
    if (!agent) throw new ApiProblem(404, 'not-found', 'Agent was not found in this Publication.');
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['observations'], agent),
      evidenceCachePolicy(publication),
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

  server.get('/v1/tape', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let observationPage;
    try {
      observationPage = paginateByKey(orderedObservations(selected), {
        publication_id: selected.publication_id,
        collection: 'tape',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (observation) => observation.observation_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    const page = {
      items: observationPage.items.map((observation) => ({
        observation,
        trace_id: traceForObservation(selected, observation.observation_id),
      })),
      next_cursor: observationPage.next_cursor,
    };
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, ['normalization', 'traces'], page),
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
