import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { CoverageResponse } from '@/lib/api/contracts/types.ts';
import { parseSignals } from '@/lib/api/signals.ts';
import { CONTRACTS_DIR } from '../../scripts/lib/paths.ts';
import { fixtureCoverage } from '@/test/fixtures/publications/records.ts';

/**
 * The coverage signal array, checked against the generated schema.
 *
 * `GET /v1/coverage` returns the complete immutable signal array. Its shape is
 * defined by the generated schema under `lib/api/contracts/schemas/`, which is
 * vendored byte-for-byte from `core/schemas` and is never edited here. This file
 * makes that schema authoritative over the fixture: a fixture that does not
 * match a variant of it is not evidence about the reader, because the interface
 * would never send it.
 *
 * The specific fact this was written for: accounting is discriminated by state.
 * A measured record carries integer counts; an unavailable record carries null
 * for both and no exclusions. The fixture used to carry integers on both, so
 * the reader was proved against a shape the interface does not send.
 */

type Schema = Readonly<Record<string, unknown>>;

const coverageSchema = JSON.parse(readFileSync(
  join(CONTRACTS_DIR, 'schemas', 'api-coverage-response.schema.json'),
  'utf8',
)) as Schema;

const signalSchema = (((coverageSchema.properties as Schema).data as Schema)
  .properties as Schema).coverage_signals as Schema;

/**
 * A matcher for the subset of JSON Schema the generated contracts use.
 *
 * The generator emits `anyOf`, `const`, `type`, `properties`, `required`,
 * `additionalProperties: false`, `items`, `pattern`, `minimum`, `minItems`,
 * `maxItems` and `uniqueItems` and nothing else, so this covers all of it. It
 * returns the reason a value did not match, so a failure names the field rather
 * than saying the whole record is wrong.
 */
function mismatch(value: unknown, schema: Schema, path: string): string | null {
  if (Array.isArray(schema.anyOf)) {
    const branches = schema.anyOf as Schema[];
    const reasons = branches
      .map((branch) => mismatch(value, branch, path))
      .filter((reason): reason is string => reason !== null);
    if (reasons.length < branches.length) return null;
    // The nearest miss is the most useful one: with 23 variants, printing all
    // of them buries the field that actually differs.
    const nearest = [...new Set(reasons)].sort((left, right) => left.length - right.length)[0];
    return path + ': matched none of ' + String(branches.length) + ' variants; nearest: '
      + String(nearest);
  }
  if ('const' in schema) {
    return value === schema.const ? null : path + ': expected ' + JSON.stringify(schema.const);
  }
  const type = schema.type as string | undefined;
  if (type === 'null') return value === null ? null : path + ': expected null';
  if (type === 'boolean') {
    return typeof value === 'boolean' ? null : path + ': expected a boolean';
  }
  if (type === 'string') {
    if (typeof value !== 'string') return path + ': expected a string';
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      return path + ': did not match ' + schema.pattern;
    }
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
      return path + ': shorter than minLength';
    }
    return null;
  }
  if (type === 'integer' || type === 'number') {
    if (typeof value !== 'number') return path + ': expected a number';
    if (type === 'integer' && !Number.isInteger(value)) return path + ': expected an integer';
    if (typeof schema.minimum === 'number' && value < schema.minimum) {
      return path + ': below minimum';
    }
    return null;
  }
  if (type === 'array') {
    if (!Array.isArray(value)) return path + ': expected an array';
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) {
      return path + ': fewer than minItems';
    }
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) {
      return path + ': more than maxItems';
    }
    if (schema.uniqueItems === true) {
      const seen = new Set(value.map((item) => JSON.stringify(item)));
      if (seen.size !== value.length) return path + ': items repeat';
    }
    const items = schema.items as Schema | undefined;
    if (items === undefined) return null;
    for (const [index, item] of value.entries()) {
      const reason = mismatch(item, items, path + '[' + String(index) + ']');
      if (reason !== null) return reason;
    }
    return null;
  }
  if (type === 'object' || schema.properties !== undefined) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return path + ': expected an object';
    }
    const record = value as Record<string, unknown>;
    const properties = (schema.properties ?? {}) as Record<string, Schema>;
    for (const key of (schema.required as string[] | undefined) ?? []) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) {
        return path + '.' + key + ': missing';
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!(key in properties)) return path + '.' + key + ': not in the contract';
      }
    }
    for (const [key, sub] of Object.entries(properties)) {
      if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
      const reason = mismatch(record[key], sub, path + '.' + key);
      if (reason !== null) return reason;
    }
    return null;
  }
  return null;
}

const signals = (fixtureCoverage() as { coverage_signals: readonly unknown[] }).coverage_signals;

describe('the fixture signal array against the generated schema', () => {
  it('finds the generated coverage signal schema', () => {
    expect(signalSchema).toBeDefined();
    expect(signals.length).toBeGreaterThan(0);
  });

  it('matches a variant of the generated schema for every signal', () => {
    const reasons = signals
      .map((signal, index) => mismatch(signal, signalSchema.items as Schema, 'signal[' + String(index) + ']'))
      .filter((reason): reason is string => reason !== null);
    expect(reasons).toEqual([]);
  });

  it('rejects the shape the fixture used to carry, so the matcher has teeth', () => {
    const unavailable = signals.find((signal) =>
      (signal as { state: string }).state === 'unavailable') as Record<string, unknown>;
    const withCounts = {
      ...unavailable,
      accounting: { candidate_count: 3, included_count: 3, exclusions: [] },
    };
    expect(mismatch(withCounts, signalSchema.items as Schema, 'signal')).not.toBeNull();
  });

  it('reads every generated-schema-valid signal without a contract error', () => {
    expect(() => parseSignals(signals, 'coverage_signals')).not.toThrow();
  });
});

/* ---------- compile-time conformance ---------- */

type Assert<T extends true> = T;
type Equals<A, B> = (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
  ? true
  : false;
type Extends<A, B> = A extends B ? true : false;

type CoverageSignal = CoverageResponse['data']['coverage_signals'][number];
type MeasuredSignal = Extract<CoverageSignal, { state: 'measured' }>;
type UnavailableSignal = Extract<CoverageSignal, { state: 'unavailable' }>;

// Both states are in the contract. A response carrying only one of them would
// stop this file compiling.
type _MeasuredExists = Assert<Equals<MeasuredSignal['state'], 'measured'>>;
type _UnavailableExists = Assert<Equals<UnavailableSignal['state'], 'unavailable'>>;

// Accounting is discriminated by state, which is what the reader relies on.
type _MeasuredCandidates = Assert<Extends<MeasuredSignal['accounting']['candidate_count'], number>>;
type _MeasuredIncluded = Assert<Extends<MeasuredSignal['accounting']['included_count'], number>>;
type _UnavailableCandidates = Assert<
  Equals<UnavailableSignal['accounting']['candidate_count'], null>
>;
type _UnavailableIncluded = Assert<
  Equals<UnavailableSignal['accounting']['included_count'], null>
>;

// The lens is an object with a kind, and the qualifier the reader keeps beside
// it is part of the contract rather than something this package invented.
type _LensKind = Assert<Extends<CoverageSignal['lens']['kind'], string>>;
type _LensQualifiers = Assert<
  Extends<
    Extract<CoverageSignal['lens'], { kind: 'upstream_origin' }>['origin'],
    string
  >
>;
type _LifecycleQualifier = Assert<
  Extends<
    Extract<CoverageSignal['lens'], { kind: 'registry_lifecycle' }>['lifecycle_status'],
    string
  >
>;
type _RelationQualifier = Assert<
  Extends<
    Extract<CoverageSignal['lens'], { kind: 'declared_owner_relation' }>['relation'],
    string
  >
>;
