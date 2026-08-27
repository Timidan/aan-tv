import { sha256Bytes } from '../capture/files.js';
import { canonicalJson } from '../evidence/canonical.js';

import type { FastifyReply, FastifyRequest } from 'fastify';

export type CachePolicy = 'immutable' | 'mutable' | 'none';

const CacheHeaders: Record<CachePolicy, string> = {
  immutable: 'public, max-age=31536000, immutable',
  mutable: 'public, max-age=5, must-revalidate',
  none: 'no-store',
};

export function sendCanonicalJson(
  request: FastifyRequest,
  reply: FastifyReply,
  value: unknown,
  cachePolicy: CachePolicy,
  contentType = 'application/json; charset=utf-8',
): FastifyReply {
  const body = Buffer.from(canonicalJson(value));
  const etag = '"' + sha256Bytes(body) + '"';
  reply.header('content-type', contentType);
  reply.header('cache-control', CacheHeaders[cachePolicy]);
  reply.header('etag', etag);
  if (request.headers['if-none-match'] === etag) {
    return reply.code(304).send();
  }
  return reply.send(body);
}

export function sendBytes(
  request: FastifyRequest,
  reply: FastifyReply,
  bytes: Buffer,
  sha256: string,
  contentType: string,
  cachePolicy: CachePolicy,
): FastifyReply {
  const etag = '"' + sha256 + '"';
  reply.header('content-type', contentType);
  reply.header('cache-control', CacheHeaders[cachePolicy]);
  reply.header('etag', etag);
  if (request.headers['if-none-match'] === etag) {
    return reply.code(304).send();
  }
  return reply.send(bytes);
}

export function sendImmutableBytes(
  request: FastifyRequest,
  reply: FastifyReply,
  bytes: Buffer,
  sha256: string,
  contentType: string,
): FastifyReply {
  return sendBytes(request, reply, bytes, sha256, contentType, 'immutable');
}
