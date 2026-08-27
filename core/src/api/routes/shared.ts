import type { FastifyRequest } from 'fastify';

import { compareText } from '../../evidence/canonical.js';
import type { NormalizedObservation } from '../../evidence/normalize.js';
import type { CachePolicy } from '../cache.js';
import type { PublicationReader, SelectedPublication } from '../context.js';
import { ApiProblem } from '../errors.js';

export type ArtifactName = keyof SelectedPublication['manifest']['artifacts'];

export function evidenceCachePolicy(requestedPublicationId?: string): CachePolicy {
  return requestedPublicationId ? 'immutable' : 'mutable';
}

export function orderedObservations(
  selected: SelectedPublication,
): NormalizedObservation[] {
  return [...selected.normalization.observations].sort((left, right) => (
    compareText(right.event.timestamp_iso, left.event.timestamp_iso)
      || compareText(left.observation_id, right.observation_id)
  ));
}

export async function selectedFor(
  reader: PublicationReader,
  requestedPublicationId?: string,
): Promise<SelectedPublication> {
  try {
    return await reader.select(requestedPublicationId);
  } catch (error) {
    const message = String(error);
    if (requestedPublicationId && /ID was invalid/i.test(message)) {
      throw new ApiProblem(400, 'invalid-request', 'Publication ID was invalid.');
    }
    if (requestedPublicationId && /ENOENT|could not be read/i.test(message)) {
      throw new ApiProblem(404, 'not-found', 'Publication was not found.');
    }
    throw new ApiProblem(
      503,
      'publication-unavailable',
      'No verified Publication can be served for this request.',
    );
  }
}

export function evidenceEnvelope(
  selected: SelectedPublication,
  artifacts: ArtifactName[],
  data: unknown,
): unknown {
  return {
    schema_version: 1,
    publication_id: selected.publication_id,
    evidence: {
      clock: 'publication',
      source_id: selected.manifest.evidence.source_id,
      attempt_id: selected.manifest.evidence.attempt_id,
      observed_at: selected.manifest.evidence.observed_at,
      cutoff_block: selected.manifest.evidence.cutoff_block,
      windows: selected.observations.signals.windows,
    },
    source: {
      capture_state: 'accepted',
      capability_contract_sha256: selected.normalization.capability_contract_sha256,
      coverage_contract_sha256: selected.normalization.coverage_contract_sha256,
    },
    provenance: {
      manifest_url: '/v1/publications/' + selected.publication_id,
      artifacts: [...new Set(artifacts)].sort(compareText).map((name) => ({
        name,
        sha256: selected.manifest.artifacts[name]!.sha256,
      })),
      input_pack_sha256: selected.manifest.input_pack_sha256,
      method_release_sha256: selected.manifest.method_release_sha256,
    },
    data,
  };
}

export function stringQuery(
  request: FastifyRequest,
  allowed: ReadonlySet<string>,
): Record<string, string> {
  const input = request.query;
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiProblem(400, 'invalid-request', 'Query parameters were invalid.');
  }
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(input)) {
    if (!allowed.has(name) || typeof value !== 'string' || value.length === 0) {
      throw new ApiProblem(400, 'invalid-request', 'Query parameter was invalid: ' + name);
    }
    result[name] = value;
  }
  return result;
}

export function pageQuery(request: FastifyRequest): {
  publication?: string;
  cursor?: string;
  limit: number;
} {
  const query = stringQuery(request, new Set(['publication', 'cursor', 'limit']));
  const limitText = query.limit ?? '25';
  if (!/^[1-9][0-9]*$/.test(limitText)) {
    throw new ApiProblem(400, 'invalid-request', 'Pagination limit must be an integer.');
  }
  const limit = Number(limitText);
  if (limit > 100) {
    throw new ApiProblem(400, 'invalid-request', 'Pagination limit must be between 1 and 100.');
  }
  return {
    limit,
    ...(query.publication ? { publication: query.publication } : {}),
    ...(query.cursor ? { cursor: query.cursor } : {}),
  };
}

export function publicationQuery(request: FastifyRequest): string | undefined {
  return stringQuery(request, new Set(['publication'])).publication;
}

export function noQuery(request: FastifyRequest): void {
  stringQuery(request, new Set());
}
