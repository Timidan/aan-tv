export interface SourceRequest {
  request_id: string;
  url: string;
  method: 'GET' | 'POST';
  headers?: Readonly<Record<string, string>>;
  body?: string;
  timeout_ms: number;
  max_response_bytes: number;
}

export interface SourceResponse {
  request_id: string;
  url: string;
  status: number;
  captured_at: string;
  headers: Readonly<Record<string, string>>;
  body: Uint8Array;
}

export interface SourceAdapter {
  request(request: SourceRequest): Promise<SourceResponse>;
}

export class SourceResponseTooLargeError extends Error {
  constructor(
    readonly requestId: string,
    readonly limit: number,
  ) {
    super('Source response ' + requestId + ' exceeded ' + limit + ' bytes');
    this.name = 'SourceResponseTooLargeError';
  }
}

export class SourceTransportError extends Error {
  constructor(
    readonly requestId: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'SourceTransportError';
  }
}

export class LiveSourceAdapter implements SourceAdapter {
  constructor(private readonly now: () => Date = () => new Date()) {}

  async request(request: SourceRequest): Promise<SourceResponse> {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), request.timeout_ms);

    try {
      const init: RequestInit = {
        method: request.method,
        signal: abort.signal,
      };
      if (request.headers) init.headers = request.headers;
      if (request.body) init.body = request.body;
      const response = await fetch(request.url, init);

      const declaredLength = Number(response.headers.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > request.max_response_bytes) {
        abort.abort();
        throw new SourceResponseTooLargeError(request.request_id, request.max_response_bytes);
      }

      const chunks: Uint8Array[] = [];
      let byteLength = 0;
      const reader = response.body?.getReader();
      if (reader) {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          byteLength += chunk.value.byteLength;
          if (byteLength > request.max_response_bytes) {
            abort.abort();
            throw new SourceResponseTooLargeError(request.request_id, request.max_response_bytes);
          }
          chunks.push(chunk.value);
        }
      }

      const body = new Uint8Array(byteLength);
      let offset = 0;
      for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
      }

      return {
        request_id: request.request_id,
        url: response.url || request.url,
        status: response.status,
        captured_at: this.now().toISOString(),
        headers: Object.fromEntries(response.headers.entries()),
        body,
      };
    } catch (error) {
      if (error instanceof SourceResponseTooLargeError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new SourceTransportError(request.request_id, message, { cause: error });
    } finally {
      clearTimeout(timeout);
    }
  }
}
