import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type {
  CurrentPublicationResponse,
  MethodResponse,
  Problem,
  StatusResponse,
  TapeFeedResponse,
  TraceResponse,
} from '@/lib/api/contracts/types.ts';
import { ROUTES } from '@/lib/api/contracts/routes.ts';
import type { EvidenceClock, LiveMonitorClock } from '@/lib/api/model.ts';
import { CONTRACTS_DIR, CORE_SCHEMA_DIR } from '../../scripts/lib/paths.ts';

/**
 * Conformance between the generated T09 contracts and what this package reads.
 *
 * The compile-time half asserts that every field the parsers depend on exists
 * in the generated types with the type they expect. The runtime half asserts
 * that the generated output still matches the exact bytes under `core/schemas`.
 *
 * Together they mean a contract change in core cannot reach a rendered page
 * unnoticed: either this file stops compiling, or the digest check fails.
 */

/* ---------- compile-time conformance ---------- */

type Assert<T extends true> = T;
type Equals<A, B> = (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
  ? true
  : false;
type Extends<A, B> = A extends B ? true : false;

// The shared evidence envelope, as the parser reads it.
type _EnvelopeClock = Assert<Equals<MethodResponse['evidence']['clock'], 'publication'>>;
type _EnvelopeAttempt = Assert<Extends<MethodResponse['evidence']['attempt_id'], string>>;
type _EnvelopeObservedAt = Assert<Extends<MethodResponse['evidence']['observed_at'], string>>;
type _EnvelopeCutoff = Assert<Extends<MethodResponse['evidence']['cutoff_block'], number>>;
type _EnvelopeWindowKind = Assert<
  Equals<MethodResponse['evidence']['windows']['current']['window_kind'], 'current'>
>;
type _EnvelopePreviousWindow = Assert<
  Equals<MethodResponse['evidence']['windows']['previous']['window_kind'], 'previous'>
>;
type _EnvelopeIntervals = Assert<
  Equals<MethodResponse['evidence']['windows']['current']['interval_semantics'], 'half_open'>
>;
type _EnvelopeSource = Assert<Extends<MethodResponse['source']['capture_state'], string>>;
type _EnvelopeProvenance = Assert<Extends<MethodResponse['provenance']['input_pack_sha256'], string>>;
type _EnvelopeMethodRelease = Assert<
  Extends<MethodResponse['provenance']['method_release_sha256'], string>
>;
type _EnvelopePublicationId = Assert<Extends<MethodResponse['publication_id'], string>>;

// The evidence view model never widens what the contract promises.
type _EvidenceClockIsPublication = Assert<Equals<EvidenceClock['clock'], 'publication'>>;

// The Live Monitor document is the separate clock, and carries no activity.
type _StatusClock = Assert<Equals<StatusResponse['clock'], 'live_monitor'>>;
type _StatusState = Assert<
  Equals<StatusResponse['state'], 'healthy' | 'quiet' | 'degraded' | 'unavailable'>
>;
type _MonitorClockIsLive = Assert<Equals<LiveMonitorClock['clock'], 'live_monitor'>>;
type _StatusHasNoData = Assert<Equals<'data' extends keyof StatusResponse ? true : false, false>>;

// The current pointer is only ever served verified.
type _CurrentVerified = Assert<Equals<CurrentPublicationResponse['signature_verified'], true>>;

// Trace responses carry a nullable explanation beside the graph.
type _TraceData = Assert<Extends<TraceResponse['data'], { readonly trace: unknown }>>;

// Problems are RFC 9457 documents with a non-sensitive detail.
type _ProblemDetail = Assert<Extends<Problem['detail'], string>>;

// The feed carries its own publication boundary.
type _FeedBoundary = Assert<Extends<TapeFeedResponse['_aan']['publication_id'], string>>;

/* ---------- runtime conformance ---------- */

type ContractsLock = {
  readonly generator: string;
  readonly openapi_version: string | null;
  readonly inputs: readonly { readonly path: string; readonly sha256: string }[];
  readonly outputs: readonly { readonly path: string; readonly sha256: string }[];
};

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

const lock = JSON.parse(
  readFileSync(join(CONTRACTS_DIR, 'contracts.lock.json'), 'utf8'),
) as ContractsLock;

describe('generated contracts', () => {
  it('records every core schema it was generated from', () => {
    expect(lock.inputs.length).toBeGreaterThan(0);
    expect(lock.inputs.some((input) => input.path === 'core/schemas/openapi.json')).toBe(true);
  });

  it('matches the exact bytes checked in under core/schemas', () => {
    const drifted = lock.inputs.filter((input) => {
      const file = input.path.replace(/^core\/schemas\//, '');
      return sha256(readFileSync(join(CORE_SCHEMA_DIR, file), 'utf8')) !== input.sha256;
    });
    expect(drifted.map((input) => input.path)).toEqual([]);
  });

  it('matches its own recorded output digests', () => {
    const drifted = lock.outputs.filter((output) =>
      sha256(readFileSync(join(CONTRACTS_DIR, output.path), 'utf8')) !== output.sha256);
    expect(drifted.map((output) => output.path)).toEqual([]);
  });

  it('vendors the schemas the client validates against', () => {
    for (const input of lock.inputs) {
      const file = input.path.replace(/^core\/schemas\//, '');
      const vendored = readFileSync(join(CONTRACTS_DIR, 'schemas', file), 'utf8');
      expect(sha256(vendored)).toBe(input.sha256);
    }
  });
});

describe('generated routes', () => {
  it('exposes the read routes this package uses', () => {
    expect(ROUTES.getStatus.path).toBe('/v1/status');
    expect(ROUTES.getCurrentPublication.path).toBe('/v1/publications/current');
    expect(ROUTES.getMethod.path).toBe('/v1/method');
  });

  it('keeps the live monitor clock free of a publication pin', () => {
    expect(ROUTES.getStatus.queryParams).toEqual([]);
  });

  it('lets every evidence route be pinned to one publication', () => {
    for (const id of ['getMethod', 'getCoverage', 'getNetwork', 'listEvents', 'listPrograms', 'searchPublication'] as const) {
      expect(ROUTES[id].queryParams).toContain('publication');
    }
  });

  it('exposes no rating, ranking or dispute surface', () => {
    const paths = Object.values(ROUTES).map((route) => route.path).join(' ');
    for (const forbidden of ['rating', 'rank', 'tier', 'score', 'trust', 'dispute']) {
      expect(paths).not.toContain(forbidden);
    }
  });

  it('reads only, and never writes', () => {
    for (const route of Object.values(ROUTES)) {
      expect(route.method).toBe('GET');
    }
  });
});
