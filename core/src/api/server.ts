import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';

import { PublicationReader } from './context.js';
import { ApiProblem, problemDocument } from './errors.js';
import { registerEvidenceRoutes } from './routes/evidence.js';
import { registerFileRoutes } from './routes/files.js';
import { registerOperationalRoutes } from './routes/operational.js';
import { registerEditorialRoutes } from './routes/editorial.js';
import type { TrustedPublicKeys } from '../publications/index.js';
import { registerExplorerRoutes } from '../explorer/routes.js';
import { registerChainRoutes } from '../chain/routes.js';
import { registerMessageRoutes } from '../live/messages-routes.js';
import { registerDeeds } from '../live/deeds.js';
import { registerLimit } from '../live/limit.js';
import { registerPairs } from '../live/pairs.js';
import { registerStateRoutes } from '../live/state-routes.js';
import { openLiveReader } from '../live/store.js';
import { registerStream } from '../live/stream.js';

export interface ReadServerOptions {
  database_path?: string;
  /** The live index: with it, everything under /v1/live is served. */
  live_database_path?: string;
  /** Proxies whose X-Forwarded-For is believed. */
  trust_proxy?: string[];
  publication_root: string;
  operational_status_path: string;
  corrections_path?: string;
  trusted_public_key: TrustedPublicKeys;
  public_base_url: string;
  /** The built app's dist/: with it, the four page routes serve its index.html with per-page link-preview tags. */
  web_root?: string;
  cors_origin?: string;
  body_limit_bytes?: number;
  /** Run full SQLite integrity_check / foreign_key_check on reader open. Defaults to true. */
  verify_database?: boolean;
}

function normalizedPublicBaseUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Read server public base URL was invalid');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)
    || parsed.username || parsed.password
    || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('Read server public base URL must be an HTTP(S) origin');
  }
  return parsed.origin;
}

function requestPath(request: FastifyRequest): string {
  return request.raw.url?.split('?')[0] ?? '/';
}

const squeeze = promisify(gzip);

export async function createReadServer(options: ReadServerOptions): Promise<FastifyInstance> {
  const publicBaseUrl = normalizedPublicBaseUrl(options.public_base_url);
  const server = Fastify({
    logger: false,
    bodyLimit: options.body_limit_bytes ?? 16 * 1024,
    trustProxy: options.trust_proxy ?? false,
  });
  server.addHook('onResponse', async (request, reply) => {
    process.stdout.write(JSON.stringify({ method: request.method, route: request.routeOptions.url ?? 'unmatched', status: reply.statusCode, duration_ms: Number(reply.elapsedTime.toFixed(3)) }) + '\n');
  });
  const reader = new PublicationReader({
    publication_root: options.publication_root,
    trusted_public_key: options.trusted_public_key,
  });

  server.addHook('onRequest', async (request, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
    const origin = request.headers.origin;
    if (options.cors_origin) reply.header('vary', 'Origin');
    if (origin && (options.cors_origin === '*' || origin === options.cors_origin)) {
      reply.header('access-control-allow-origin', options.cors_origin === '*' ? '*' : origin);
    } else if (!origin && options.cors_origin) {
      reply.header('access-control-allow-origin', options.cors_origin);
    }
    if (request.method === 'GET' || request.method === 'HEAD') {
      const contentLength = request.headers['content-length'];
      if (request.headers['transfer-encoding']
        || (contentLength !== undefined && contentLength !== '0')) {
        throw new ApiProblem(400, 'invalid-request', 'Read requests cannot include a body.');
      }
    }
  });

  // Text shrinks to a fifth on its way out; pictures, archives and the live stream pass as they are.
  server.addHook('onSend', async (request, reply, payload) => {
    if (!(typeof payload === 'string' || Buffer.isBuffer(payload)) || payload.length < 1_024 || !/json|text|xml/.test(String(reply.getHeader('content-type')))) return payload;
    reply.header('vary', options.cors_origin ? 'Origin, Accept-Encoding' : 'Accept-Encoding');
    if (!/\bgzip\b/.test(String(request.headers['accept-encoding'] ?? ''))) return payload;
    reply.header('content-encoding', 'gzip');
    return squeeze(payload);
  });

  server.options('/*', async (request, reply) => {
    reply.header('access-control-allow-methods', 'GET, HEAD, OPTIONS');
    reply.header('access-control-allow-headers', 'If-None-Match, Content-Type');
    reply.header('access-control-max-age', '600');
    return reply.code(204).send();
  });

  registerOperationalRoutes(server, {
    reader,
    operational_status_path: options.operational_status_path,
  });
  registerEvidenceRoutes(server, reader);
  registerFileRoutes(server, reader, { public_base_url: publicBaseUrl });
  registerEditorialRoutes(server, reader, { public_base_url: publicBaseUrl });
  if (options.database_path) {
    const explorerDatabase = await registerExplorerRoutes(server, options.database_path, {
      public_base_url: publicBaseUrl,
      ...(options.web_root ? { web_root: options.web_root } : {}),
      ...(options.corrections_path ? { corrections_path: options.corrections_path } : {}),
      ...(options.verify_database !== undefined ? { verify_database: options.verify_database } : {}),
    });
    registerChainRoutes(server, explorerDatabase);
  }
  if (options.live_database_path) {
    const live = openLiveReader(options.live_database_path);
    server.addHook('onClose', async () => { live.close(); });
    registerLimit(server);
    registerMessageRoutes(server, live);
    registerPairs(server, live);
    registerDeeds(server, live);
    registerStream(server, live);
    registerStateRoutes(server, live, publicBaseUrl);
  }

  server.setNotFoundHandler((request, reply) => {
    const document = problemDocument({
      status: 404,
      code: 'not-found',
      detail: 'No v1 resource matches this request.',
      instance: requestPath(request),
    });
    reply.type('application/problem+json').header('cache-control', 'no-store').code(404).send(document);
  });

  server.setErrorHandler((error, request, reply) => {
    const candidate = error as { validation?: unknown; statusCode?: number };
    let problem: ApiProblem;
    if (error instanceof ApiProblem) {
      problem = error;
    } else if (candidate.validation !== undefined) {
      problem = new ApiProblem(400, 'invalid-request', 'Request validation failed.');
    } else if (candidate.statusCode === 413) {
      problem = new ApiProblem(413, 'payload-too-large', 'Request payload exceeded the limit.');
    } else {
      problem = new ApiProblem(500, 'internal-error', 'The request could not be completed.');
    }
    reply
      .type('application/problem+json')
      .header('cache-control', 'no-store')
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
