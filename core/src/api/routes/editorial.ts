import type { FastifyInstance } from 'fastify';

import { compareText } from '../../evidence/canonical.js';
import type { EditionArtifact } from '../../editorial/types.js';
import { sendCanonicalJson } from '../cache.js';
import type { PublicationReader, SelectedPublication } from '../context.js';
import { ApiProblem } from '../errors.js';
import { paginateByKey } from '../pagination.js';
import {
  evidenceCachePolicy,
  evidenceEnvelope,
  pageQuery,
  publicationQuery,
  selectedFor,
} from './shared.js';

function editionArtifacts(selected: SelectedPublication): [] | ['editions'] {
  return selected.manifest.artifacts.editions ? ['editions'] : [];
}

function correctionArtifacts(selected: SelectedPublication): [] | ['corrections'] {
  return selected.manifest.artifacts.corrections ? ['corrections'] : [];
}

function orderedEditions(selected: SelectedPublication): EditionArtifact[] {
  return [...selected.editions.editions].sort((left, right) => (
    compareText(right.approval.approved_at, left.approval.approved_at)
    || compareText(left.slug, right.slug)
  ));
}

export function registerEditorialRoutes(
  server: FastifyInstance,
  reader: PublicationReader,
  input: { public_base_url: string },
): void {
  server.get('/v1/editions', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let page;
    try {
      page = paginateByKey(orderedEditions(selected), {
        publication_id: selected.publication_id,
        collection: 'editions',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (edition) => edition.edition_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, editionArtifacts(selected), page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/v1/editions/:slug', async (request, reply) => {
    const { slug } = request.params as { slug?: string };
    if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new ApiProblem(400, 'invalid-request', 'Edition slug was invalid.');
    }
    const publication = publicationQuery(request);
    const selected = await selectedFor(reader, publication);
    const edition = selected.editions.editions.find((item) => item.slug === slug);
    if (!edition) throw new ApiProblem(404, 'not-found', 'Edition was not found.');
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, editionArtifacts(selected), edition),
      evidenceCachePolicy(publication),
    );
  });

  server.get('/v1/corrections', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    const ordered = [...selected.corrections.corrections].sort((left, right) => (
      compareText(right.approval.approved_at, left.approval.approved_at)
      || compareText(left.correction_id, right.correction_id)
    ));
    let page;
    try {
      page = paginateByKey(ordered, {
        publication_id: selected.publication_id,
        collection: 'corrections',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (correction) => correction.correction_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    return sendCanonicalJson(
      request,
      reply,
      evidenceEnvelope(selected, correctionArtifacts(selected), page),
      evidenceCachePolicy(query.publication),
    );
  });

  server.get('/feed/editions.json', async (request, reply) => {
    const query = pageQuery(request);
    const selected = await selectedFor(reader, query.publication);
    let page;
    try {
      page = paginateByKey(orderedEditions(selected), {
        publication_id: selected.publication_id,
        collection: 'edition-feed',
        limit: query.limit,
        cursor: query.cursor ?? null,
        key: (edition) => edition.edition_id,
      });
    } catch {
      throw new ApiProblem(400, 'invalid-request', 'Pagination cursor was invalid.');
    }
    const feedUrl = input.public_base_url + '/feed/editions.json'
      + (query.publication ? '?publication=' + selected.publication_id : '');
    const feed = {
      version: 'https://jsonfeed.org/version/1.1',
      title: 'AAN-TV Editions',
      home_page_url: input.public_base_url + '/',
      feed_url: feedUrl,
      ...(page.next_cursor ? {
        next_url: input.public_base_url + '/feed/editions.json?publication='
          + selected.publication_id + '&limit=' + query.limit
          + '&cursor=' + encodeURIComponent(page.next_cursor),
      } : {}),
      _aan: {
        schema_version: 1,
        publication_id: selected.publication_id,
        evidence_cutoff_block: selected.manifest.evidence.cutoff_block,
        evidence_observed_at: selected.manifest.evidence.observed_at,
      },
      items: page.items.map((edition) => ({
        id: edition.edition_id,
        url: input.public_base_url + '/editions/' + edition.slug
          + '?publication=' + selected.publication_id,
        title: edition.title,
        summary: edition.summary,
        content_text: edition.body_markdown,
        date_published: edition.approval.approved_at,
        authors: edition.authors.map((name) => ({ name })),
        _aan: {
          evidence_publication_id: edition.evidence_publication_id,
          approval: edition.approval,
          evidence_refs: edition.evidence_refs,
          source_sha256: edition.source_sha256,
        },
      })),
    };
    return sendCanonicalJson(
      request,
      reply,
      feed,
      evidenceCachePolicy(query.publication),
      'application/feed+json; charset=utf-8',
    );
  });
}
