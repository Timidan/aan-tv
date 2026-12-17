import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { Value } from '@sinclair/typebox/value';

import { ApiProblem, problemDocument } from '../api/errors.js';
import { Listing, validLinks } from '../explorer/listings.js';
import { DisputeSpool } from './spool.js';
import {
  DisputeIntakeSchema,
  PublicCaseIdSchema,
  ReceiptTokenSchema,
} from './types.js';
import type { RandomBytes } from './receipt.js';
import { renderIntakeOpenApiDocument } from './openapi.js';

export interface IntakeServerOptions {
  spool_root: string;
  rate_limit_secret: Uint8Array;
  cors_origin: string;
  /** Proxies whose forwarding headers name the client; loopback when the proxy shares the host. */
  trust_proxy?: string[];
  now?: () => Date;
  random_bytes?: RandomBytes;
  body_limit_bytes?: number;
}

function requestPath(request: FastifyRequest): string {
  return request.raw.url?.split('?')[0] ?? '/';
}

export async function createIntakeServer(
  options: IntakeServerOptions,
): Promise<FastifyInstance> {
  const server = Fastify({
    logger: false,
    bodyLimit: options.body_limit_bytes ?? 16 * 1024,
    // Trust forwarding headers only from the proxy in front of this server so the
    // application limit keys the real client: loopback on one host, the proxy's network in a container.
    trustProxy: options.trust_proxy ?? ['127.0.0.1', '::1'],
  });
  const spool = new DisputeSpool({
    root: options.spool_root,
    rate_limit_secret: options.rate_limit_secret,
    ...(options.now ? { now: options.now } : {}),
    ...(options.random_bytes ? { random_bytes: options.random_bytes } : {}),
  });

  server.addHook('onRequest', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    reply.header('cache-control', 'no-store');
    reply.header('vary', 'Origin');
    const origin = request.headers.origin;
    if (origin === options.cors_origin) {
      reply.header('access-control-allow-origin', origin);
    } else if (origin || request.headers['sec-fetch-site'] === 'cross-site') {
      throw new ApiProblem(403, 'forbidden', 'Cross-site dispute intake is not allowed.');
    }
  });

  server.options('/*', async (request, reply) => {
    if (request.headers.origin !== options.cors_origin) {
      throw new ApiProblem(403, 'forbidden', 'CORS origin was not allowed.');
    }
    reply.header('access-control-allow-methods', 'GET, POST, OPTIONS');
    reply.header('access-control-allow-headers', 'Content-Type');
    reply.header('access-control-max-age', '600');
    return reply.code(204).send();
  });

  server.post('/intake/listings', async (request, reply) => {
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] ?? '')) {
      throw new ApiProblem(415, 'unsupported-media-type', 'Listings require JSON.');
    }
    const item = request.body;
    if (!Value.Check(Listing, item) || !validLinks(item) || !!item.signature !== !!item.signer_address) {
      throw new ApiProblem(400, 'invalid-request', 'Check program, category, HTTPS links and optional signature pair.');
    }
    try {
      return reply.code(202).send(await spool.list(item, request.ip));
    } catch (error) {
      if (/rate limit/i.test(String(error))) throw new ApiProblem(429, 'too-many-requests', 'Submission rate limit exceeded.');
      throw error;
    }
  });

  server.post('/intake/v1/disputes', async (request, reply) => {
    const contentType = request.headers['content-type'] ?? '';
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType)) {
      throw new ApiProblem(
        415,
        'unsupported-media-type',
        'Dispute intake accepts only application/json.',
      );
    }
    if (!Value.Check(DisputeIntakeSchema, request.body)) {
      throw new ApiProblem(400, 'invalid-request', 'Dispute submission failed its contract.');
    }
    try {
      const receipt = await spool.submit(request.body, request.ip);
      return reply.code(202).send(receipt);
    } catch (error) {
      if (/rate limit/i.test(String(error))) {
        throw new ApiProblem(429, 'too-many-requests', 'Dispute submission rate limit exceeded.');
      }
      throw error;
    }
  });

  server.get('/intake/v1/disputes/:receiptToken/status', async (request, reply) => {
    const { receiptToken } = request.params as { receiptToken?: string };
    if (!Value.Check(ReceiptTokenSchema, receiptToken)) {
      throw new ApiProblem(404, 'not-found', 'Dispute receipt was not found.');
    }
    try {
      return reply.send(await spool.status(receiptToken));
    } catch {
      throw new ApiProblem(404, 'not-found', 'Dispute receipt was not found.');
    }
  });

  server.get('/intake/v1/cases/:publicCaseId', async (request, reply) => {
    const { publicCaseId } = request.params as { publicCaseId?: string };
    if (!Value.Check(PublicCaseIdSchema, publicCaseId)) {
      throw new ApiProblem(404, 'not-found', 'Public dispute case was not found.');
    }
    try {
      return reply.send(await spool.publicStatus(publicCaseId));
    } catch {
      throw new ApiProblem(404, 'not-found', 'Public dispute case was not found.');
    }
  });

  server.get('/intake/v1/openapi.json', async (_request, reply) => (
    reply.send(renderIntakeOpenApiDocument())
  ));

  server.setNotFoundHandler((request, reply) => {
    reply
      .type('application/problem+json')
      .code(404)
      .send(problemDocument({
        status: 404,
        code: 'not-found',
        detail: 'No intake resource matches this request.',
        instance: requestPath(request),
      }));
  });

  server.setErrorHandler((error, request, reply) => {
    const candidate = error as { statusCode?: number };
    let problem: ApiProblem;
    if (error instanceof ApiProblem) {
      problem = error;
    } else if (candidate.statusCode === 400) {
      problem = new ApiProblem(400, 'invalid-request', 'Malformed intake request.');
    } else if (candidate.statusCode === 413) {
      problem = new ApiProblem(413, 'payload-too-large', 'Request payload exceeded 16 KiB.');
    } else if (candidate.statusCode === 415) {
      problem = new ApiProblem(415, 'unsupported-media-type', 'Unsupported request media type.');
    } else {
      problem = new ApiProblem(500, 'internal-error', 'The intake request could not be completed.');
    }
    reply
      .type('application/problem+json')
      .code(problem.status)
      .send(problemDocument({
        status: problem.status,
        code: problem.code,
        detail: problem.message,
        instance: requestPath(request),
      }));
  });

  await server.ready();
  return server;
}
