/**
 * Field readers for JSON that arrived over the network.
 *
 * The generated contracts describe what the read interface promises. These
 * helpers check what actually arrived, because a page must not render a value
 * it did not receive. `test/unit/contract-conformance.test.ts` asserts at
 * compile time that the view models built from these readers stay assignable
 * from the generated contract types, so drift in either direction is caught.
 */

export type JsonObject = Readonly<Record<string, unknown>>;

export class ContractError extends Error {
  constructor(readonly path: string, message: string) {
    super(path + ': ' + message);
    this.name = 'ContractError';
  }
}

export function asObject(value: unknown, path: string): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ContractError(path, 'expected an object');
  }
  return value as JsonObject;
}

export function asArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) throw new ContractError(path, 'expected an array');
  return value;
}

export function field(source: JsonObject, key: string, path: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(source, key)) {
    throw new ContractError(path + '.' + key, 'missing');
  }
  return source[key];
}

/**
 * A field one variant of a contract carries and another does not.
 *
 * `undefined` means the variant did not name it, which is different from the
 * variant naming it as null. Callers keep that difference.
 */
export function optionalField(source: JsonObject, key: string): unknown | undefined {
  return Object.prototype.hasOwnProperty.call(source, key) ? source[key] : undefined;
}

export function asString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value === '') {
    throw new ContractError(path, 'expected a non-empty string');
  }
  return value;
}

export function asInteger(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new ContractError(path, 'expected an integer');
  }
  return value;
}

export function asNullableInteger(value: unknown, path: string): number | null {
  return value === null ? null : asInteger(value, path);
}

/**
 * A field the contract states this variant carries as null.
 *
 * Reading it explicitly keeps a discriminated contract discriminated: a record
 * that says it has no measurement must also carry no counts.
 */
export function asNull(value: unknown, path: string): null {
  if (value !== null) throw new ContractError(path, 'expected null');
  return null;
}

export function asNullableString(value: unknown, path: string): string | null {
  return value === null ? null : asString(value, path);
}

export function asStringArray(value: unknown, path: string): readonly string[] {
  return asArray(value, path).map((item, index) => asString(item, path + '[' + String(index) + ']'));
}

export function asLiteral<const T extends string>(
  value: unknown,
  allowed: readonly T[],
  path: string,
): T {
  const text = asString(value, path);
  const match = allowed.find((candidate) => candidate === text);
  if (match === undefined) {
    throw new ContractError(path, 'expected one of ' + allowed.join(', '));
  }
  return match;
}

const SHA256 = /^[a-f0-9]{64}$/;
const PUBLICATION_ID = /^pub_[a-f0-9]{64}$/;
const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const ISO_OPTIONAL_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

export function asSha256(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!SHA256.test(text)) throw new ContractError(path, 'expected a lowercase SHA-256 digest');
  return text;
}

export function asPublicationId(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!PUBLICATION_ID.test(text)) throw new ContractError(path, 'expected pub_<sha256>');
  return text;
}

export function asNullablePublicationId(value: unknown, path: string): string | null {
  return value === null ? null : asPublicationId(value, path);
}

/** Publication timestamps always carry milliseconds. */
export function asEvidenceTimestamp(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!ISO_MS.test(text)) throw new ContractError(path, 'expected an ISO-8601 UTC timestamp');
  return text;
}

/** Live Monitor timestamps may omit milliseconds. */
export function asMonitorTimestamp(value: unknown, path: string): string {
  const text = asString(value, path);
  if (!ISO_OPTIONAL_MS.test(text)) {
    throw new ContractError(path, 'expected an ISO-8601 UTC timestamp');
  }
  return text;
}

export function isPublicationId(value: string): boolean {
  return PUBLICATION_ID.test(value);
}
