import { sha256Bytes } from '../capture/files.js';

export function canonicalJson(value: unknown): string {
  if (value === undefined) throw new Error('Canonical JSON cannot contain undefined');
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Canonical JSON cannot contain non-finite numbers');
  }
  if (typeof value === 'bigint' || typeof value === 'function' || typeof value === 'symbol') {
    throw new Error('Canonical JSON value was not JSON-compatible');
  }
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    return '{' + Object.entries(value)
      .sort(([left], [right]) => compareText(left, right))
      .map(([key, item]) => JSON.stringify(key) + ':' + canonicalJson(item))
      .join(',') + '}';
  }
  return JSON.stringify(value);
}

export function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function contentSha256(value: unknown): string {
  return sha256Bytes(canonicalJson(value));
}

export function stableId(prefix: string, domain: string, value: unknown): string {
  if (!/^[a-z][a-z0-9_]*_$/.test(prefix)) {
    throw new Error('Stable ID prefix was invalid: ' + prefix);
  }
  if (!/^aan-tv\/[a-z][a-z0-9-]*\/v[1-9][0-9]*$/.test(domain)) {
    throw new Error('Stable ID domain was invalid: ' + domain);
  }
  return prefix + sha256Bytes(domain + '\0' + canonicalJson(value));
}
