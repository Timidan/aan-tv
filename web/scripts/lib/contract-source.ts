import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CORE_SCHEMA_DIR } from './paths.ts';

/**
 * The T09 handoff contract is the set of checked-in files under
 * `core/schemas/`. The web package never imports core source: it derives its
 * client contract from these exact bytes and records their digests so a core
 * regeneration cannot silently change what the UI believes it is reading.
 */
export type ContractSourceFile = {
  /** File name as checked in under `core/schemas/`. */
  readonly file: string;
  /** Exact bytes, UTF-8 decoded. */
  readonly text: string;
  /** SHA-256 of the exact bytes. */
  readonly sha256: string;
};

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function read(file: string): ContractSourceFile {
  const text = readFileSync(join(CORE_SCHEMA_DIR, file), 'utf8');
  return { file, text, sha256: sha256(text) };
}

/** The generated OpenAPI 3.1 document that describes the V1 read interface. */
export function readOpenApiSource(): ContractSourceFile {
  return read('openapi.json');
}

/**
 * Every checked-in response contract, in byte-stable file-name order. Sorting
 * uses code-unit comparison so the generated output does not depend on the
 * machine locale.
 */
export function readResponseSources(): readonly ContractSourceFile[] {
  return readdirSync(CORE_SCHEMA_DIR)
    .filter((file) => file.startsWith('api-') && file.endsWith('.schema.json'))
    .sort(compareCodeUnits)
    .map(read);
}

/**
 * The dispute intake contract, which is deliberately a separate document.
 *
 * Intake is isolated from the read interface: a different OpenAPI file, a
 * different base URL, and the only write this package performs. Generating it
 * separately keeps that separation visible in the generated output instead of
 * folding one write route into the read route table.
 */
export function readIntakeOpenApiSource(): ContractSourceFile {
  return read('intake-openapi.json');
}

/** Every checked-in dispute contract, in byte-stable file-name order. */
export function readIntakeSchemaSources(): readonly ContractSourceFile[] {
  return readdirSync(CORE_SCHEMA_DIR)
    .filter((file) => file.startsWith('dispute-') && file.endsWith('.schema.json'))
    .sort(compareCodeUnits)
    .map(read);
}

export function compareCodeUnits(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * `api-trace-response.schema.json` -> `TraceResponse`, and
 * `dispute-receipt.schema.json` -> `DisputeReceipt`.
 * The name is derived, never hand-maintained, so a new contract file appears
 * in the generated output without an edit here.
 */
export function typeNameForContractFile(file: string): string {
  const stem = file.replace(/^api-/, '').replace(/\.schema\.json$/, '');
  return stem
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}
