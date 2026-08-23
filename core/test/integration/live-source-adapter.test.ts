import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, test } from 'vitest';

import { LiveSourceAdapter, SourceResponseTooLargeError } from '../../src/capture/index.js';

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
});

async function fixtureUrl(body: string): Promise<string> {
  const server = createServer((_request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(body);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return 'http://127.0.0.1:' + address.port;
}

describe('live source adapter', () => {
  test('returns the original response bytes and metadata', async () => {
    const body = '{"exact":true}\n';
    const url = await fixtureUrl(body);
    const adapter = new LiveSourceAdapter(() => new Date('2026-08-23T18:13:54.000Z'));

    const response = await adapter.request({
      request_id: 'fixture',
      url,
      method: 'GET',
      timeout_ms: 1_000,
      max_response_bytes: 1_000,
    });

    expect(new TextDecoder().decode(response.body)).toBe(body);
    expect(response.status).toBe(200);
    expect(response.captured_at).toBe('2026-08-23T18:13:54.000Z');
  });

  test('stops reading when the configured byte ceiling is crossed', async () => {
    const url = await fixtureUrl('{"larger":"than-limit"}');
    const adapter = new LiveSourceAdapter();

    await expect(adapter.request({
      request_id: 'oversize',
      url,
      method: 'GET',
      timeout_ms: 1_000,
      max_response_bytes: 8,
    })).rejects.toBeInstanceOf(SourceResponseTooLargeError);
  });

  test('retries transient read-only HTTP failures with a bounded attempt count', async () => {
    let requestCount = 0;
    const server = createServer((_request, response) => {
      requestCount += 1;
      response.setHeader('content-type', 'application/json');
      if (requestCount < 3) {
        response.statusCode = 503;
        response.end('{"ok":false}');
      } else {
        response.end('{"ok":true}');
      }
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    const adapter = new LiveSourceAdapter(
      () => new Date('2026-08-23T18:13:54.000Z'),
      3,
      async () => undefined,
    );

    const response = await adapter.request({
      request_id: 'transient',
      url: 'http://127.0.0.1:' + address.port,
      method: 'GET',
      timeout_ms: 1_000,
      max_response_bytes: 1_000,
    });

    expect(requestCount).toBe(3);
    expect(response.status).toBe(200);
    expect(response.transport_attempts).toBe(3);
  });

  test('returns the final unavailable response after exhausting bounded retries', async () => {
    let requestCount = 0;
    const server = createServer((_request, response) => {
      requestCount += 1;
      response.statusCode = 503;
      response.setHeader('content-type', 'application/json');
      response.end('{"ok":false}');
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    const adapter = new LiveSourceAdapter(
      () => new Date('2026-08-23T18:13:54.000Z'),
      3,
      async () => undefined,
    );

    const response = await adapter.request({
      request_id: 'unavailable',
      url: 'http://127.0.0.1:' + address.port,
      method: 'GET',
      timeout_ms: 1_000,
      max_response_bytes: 1_000,
    });

    expect(requestCount).toBe(3);
    expect(response.status).toBe(503);
    expect(response.transport_attempts).toBe(3);
    expect(new TextDecoder().decode(response.body)).toBe('{"ok":false}');
  });
});
