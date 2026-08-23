import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  sha256Bytes,
  writeDurableFile,
} from './files.js';
import { SourceTransportError } from './source.js';
import type {
  SourceAdapter,
  SourceRequest,
  SourceResponse,
} from './source.js';

export interface RecordedExchange {
  sequence: number;
  request_id: string;
  request_url: string;
  request_method: SourceRequest['method'];
  request_headers: Readonly<Record<string, string>>;
  request_body: string | null;
  request_body_sha256: string;
  timeout_ms: number;
  max_response_bytes: number;
  response_url: string;
  response_status: number;
  response_captured_at: string;
  response_headers: Readonly<Record<string, string>>;
  response_body_path: string;
  response_body_sha256: string;
  response_body_bytes: number;
  response_transport_attempts: number;
}

export interface RecordedFailure {
  sequence: number;
  request_id: string;
  request_url: string;
  request_method: SourceRequest['method'];
  request_body_sha256: string;
  error_name: string;
  error_message: string;
  transport_attempts: number;
}

export interface RequestManifest {
  schema_version: 1;
  exchanges: RecordedExchange[];
  failures: RecordedFailure[];
}

function safeRequestId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_.-]+/g, '_');
}

function stableRecord(value: Readonly<Record<string, string>>): string {
  return JSON.stringify(Object.entries(value).sort(([left], [right]) => left.localeCompare(right)));
}

export class RecordingSourceAdapter implements SourceAdapter {
  private readonly exchanges = new Map<number, RecordedExchange>();
  private readonly failures = new Map<number, RecordedFailure>();
  private readonly pending = new Set<Promise<unknown>>();
  private nextSequence = 0;

  constructor(
    private readonly delegate: SourceAdapter,
    private readonly stagingPath: string,
  ) {}

  async request(request: SourceRequest): Promise<SourceResponse> {
    const sequence = ++this.nextSequence;
    const operation = this.capture(sequence, request);
    this.pending.add(operation);
    try {
      return await operation;
    } finally {
      this.pending.delete(operation);
    }
  }

  private async capture(sequence: number, request: SourceRequest): Promise<SourceResponse> {
    let response: SourceResponse;
    try {
      response = await this.delegate.request(request);
    } catch (error) {
      this.failures.set(sequence, {
        sequence,
        request_id: request.request_id,
        request_url: request.url,
        request_method: request.method,
        request_body_sha256: sha256Bytes(request.body ?? ''),
        error_name: error instanceof Error ? error.name : 'Error',
        error_message: error instanceof Error ? error.message : String(error),
        transport_attempts: error instanceof SourceTransportError ? error.attemptCount : 1,
      });
      throw error;
    }
    const bodyPath = join(
      'responses',
      String(sequence).padStart(4, '0') + '-' + safeRequestId(request.request_id) + '.body',
    );

    // The exact upstream bytes are durable before the parser receives them.
    await writeDurableFile(join(this.stagingPath, bodyPath), response.body);
    this.exchanges.set(sequence, {
      sequence,
      request_id: request.request_id,
      request_url: request.url,
      request_method: request.method,
      request_headers: request.headers ?? {},
      request_body: request.body ?? null,
      request_body_sha256: sha256Bytes(request.body ?? ''),
      timeout_ms: request.timeout_ms,
      max_response_bytes: request.max_response_bytes,
      response_url: response.url,
      response_status: response.status,
      response_captured_at: response.captured_at,
      response_headers: response.headers,
      response_body_path: bodyPath,
      response_body_sha256: sha256Bytes(response.body),
      response_body_bytes: response.body.byteLength,
      response_transport_attempts: response.transport_attempts ?? 1,
    });
    return response;
  }

  async settle(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending]);
    }
  }

  manifest(): RequestManifest {
    const exchanges = [...this.exchanges.values()]
      .sort((left, right) => left.sequence - right.sequence);
    const failures = [...this.failures.values()]
      .sort((left, right) => left.sequence - right.sequence);
    if (exchanges.length + failures.length !== this.nextSequence) {
      throw new Error('Cannot finalize a request manifest with incomplete exchanges');
    }
    return {
      schema_version: 1,
      exchanges: exchanges.map((exchange) => ({ ...exchange })),
      failures: failures.map((failure) => ({ ...failure })),
    };
  }
}

export class FrozenReplayAdapter implements SourceAdapter {
  private readonly exchangesByRequestId: Map<string, RecordedExchange>;
  private readonly consumed = new Set<string>();

  private constructor(
    private readonly rawPath: string,
    private readonly manifestValue: RequestManifest,
  ) {
    this.exchangesByRequestId = new Map();
    for (const exchange of manifestValue.exchanges) {
      if (this.exchangesByRequestId.has(exchange.request_id)) {
        throw new Error('Replay manifest has duplicate request ID: ' + exchange.request_id);
      }
      this.exchangesByRequestId.set(exchange.request_id, exchange);
    }
  }

  static async open(rawPath: string): Promise<FrozenReplayAdapter> {
    const manifestValue = JSON.parse(
      await readFile(join(rawPath, 'requests.json'), 'utf8'),
    ) as RequestManifest;
    if (
      manifestValue.schema_version !== 1
      || !Array.isArray(manifestValue.exchanges)
      || !Array.isArray(manifestValue.failures)
    ) {
      throw new Error('Invalid request replay manifest');
    }
    if (manifestValue.failures.length > 0) {
      throw new Error('Cannot replay a capture with failed source exchanges');
    }
    return new FrozenReplayAdapter(rawPath, manifestValue);
  }

  async request(request: SourceRequest): Promise<SourceResponse> {
    const exchange = this.exchangesByRequestId.get(request.request_id);
    if (!exchange) throw new Error('Replay requested an exchange that was not captured: ' + request.request_id);
    if (this.consumed.has(request.request_id)) {
      throw new Error('Replay requested an exchange more than once: ' + request.request_id);
    }
    this.consumed.add(request.request_id);

    if (
      exchange.request_id !== request.request_id
      || exchange.request_url !== request.url
      || exchange.request_method !== request.method
      || exchange.request_body !== (request.body ?? null)
      || exchange.request_body_sha256 !== sha256Bytes(request.body ?? '')
      || stableRecord(exchange.request_headers) !== stableRecord(request.headers ?? {})
      || exchange.timeout_ms !== request.timeout_ms
      || exchange.max_response_bytes !== request.max_response_bytes
    ) {
      throw new Error('Replay request diverged at exchange ' + exchange.sequence);
    }

    const responseRoot = resolve(this.rawPath, 'responses');
    const bodyPath = resolve(this.rawPath, exchange.response_body_path);
    if (!bodyPath.startsWith(responseRoot + '/')) {
      throw new Error('Replay body path escaped the response directory');
    }
    const body = await readFile(bodyPath);
    if (
      body.byteLength !== exchange.response_body_bytes
      || sha256Bytes(body) !== exchange.response_body_sha256
    ) {
      throw new Error('Replay body checksum mismatch: ' + exchange.request_id);
    }
    return {
      request_id: exchange.request_id,
      url: exchange.response_url,
      status: exchange.response_status,
      captured_at: exchange.response_captured_at,
      headers: exchange.response_headers,
      body,
      transport_attempts: exchange.response_transport_attempts,
    };
  }

  assertComplete(): void {
    if (this.consumed.size !== this.manifestValue.exchanges.length) {
      throw new Error(
        'Replay consumed ' + this.consumed.size + ' of '
        + this.manifestValue.exchanges.length + ' exchanges',
      );
    }
  }
}
