import type { FastifyInstance } from 'fastify';

import { ApiProblem } from '../api/errors.js';
import { networkOf } from './stream.js';

const HOLD = 120, PER_SECOND = 15; // a page takes about ten reads
const DEAR = /^\/v1\/live\/(messages|activity|pairs|deeds|stretch|address|feed)/; // up to 60 ms of the only thread, or calls to a node: these cost three

/** Keeps one visitor from taking all of the server's time. */
export function registerLimit(server: FastifyInstance): void {
  const visitors = new Map<string, { left: number; at: number }>();
  server.addHook('onRequest', async (request, reply) => {
    const at = performance.now(), who = networkOf(request.ip), had = visitors.get(who) ?? { left: HOLD, at };
    const left = Math.min(HOLD, had.left + (at - had.at) / 1_000 * PER_SECOND) - (DEAR.test(request.url) ? 3 : 1);
    if (left < 0) {
      reply.header('retry-after', '1');
      throw new ApiProblem(429, 'too-many-requests', 'Too many requests at once. Try again in a moment.');
    }
    if (visitors.size >= 10_000) visitors.clear(); // ponytail: forgives everybody at once; drop only the oldest if that is ever abused
    visitors.set(who, { left, at });
  });
}
