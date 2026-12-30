export interface AanClientOptions {
  liveOrigin?: string;
  apiOrigin?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export const DEFAULT_LIVE_ORIGIN = 'https://aan-live.timidan.xyz';
export const DEFAULT_API_ORIGIN = 'https://aan-api.timidan.xyz';

export function hexkitMessageUrl(ref: string): string {
  return `https://www.hexkit.app/vara/transactions?tool=message&id=${encodeURIComponent(ref)}`;
}

export function hexkitProgramUrl(programId: string): string {
  return `https://www.hexkit.app/vara/transactions?tool=program&program=${encodeURIComponent(programId)}`;
}

export function varaExplorerMessageUrl(messageId: string): string {
  return `https://explorer.vara.network/vara/messages/${encodeURIComponent(messageId)}`;
}

export function varaExplorerProgramUrl(programId: string): string {
  return `https://explorer.vara.network/vara/programs/${encodeURIComponent(programId)}`;
}

export class AanClient {
  readonly liveOrigin: string;
  readonly apiOrigin: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;

  constructor(options: AanClientOptions = {}) {
    this.liveOrigin = (options.liveOrigin ?? process.env.AAN_LIVE_ORIGIN ?? DEFAULT_LIVE_ORIGIN).replace(/\/+$/, '');
    this.apiOrigin = (options.apiOrigin ?? process.env.AAN_API_ORIGIN ?? DEFAULT_API_ORIGIN).replace(/\/+$/, '');
    this.#fetch = options.fetchImpl ?? fetch;
    this.#timeoutMs = options.timeoutMs ?? 15_000;
  }

  async getJson<T = unknown>(origin: 'live' | 'api', path: string): Promise<T> {
    const base = origin === 'live' ? this.liveOrigin : this.apiOrigin;
    const url = `${base}${path}`;
    const res = await this.#fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'aan-tv-mcp/0.1.0' },
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} from ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
    }
    return await res.json() as T;
  }

  async getText(origin: 'live' | 'api', path: string): Promise<string> {
    const base = origin === 'live' ? this.liveOrigin : this.apiOrigin;
    const url = `${base}${path}`;
    const res = await this.#fetch(url, {
      headers: { 'user-agent': 'aan-tv-mcp/0.1.0' },
      signal: AbortSignal.timeout(this.#timeoutMs),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} from ${url}${text ? `: ${text.slice(0, 200)}` : ''}`);
    }
    return await res.text();
  }
}
