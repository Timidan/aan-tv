/**
 * Contract-shaped fixtures.
 *
 * These are test inputs. They are never imported by `app/`, `components/` or
 * `lib/` — lint blocks that — so no invented identifier, digest, count or
 * timestamp can reach a rendered surface. Their only job is to give the shared
 * states and evidence components a well-formed shape to render.
 *
 * Values are structurally valid and deliberately obvious: digests are repeated
 * nibble runs, not the output of any build.
 */

function digest(nibble: string): string {
  return nibble.repeat(64).slice(0, 64);
}

/**
 * A fixture digest that differs from its siblings.
 *
 * Sixteen repeated-nibble runs are not enough identifiers for a fixture
 * Publication that carries one signal per lens, and two signals sharing an
 * identifier would collide in a React key and in a DOM id. This keeps the
 * recognisable run and varies the last two characters, so the value is still
 * obviously a fixture on sight.
 */
function digestAt(nibble: string, index: number): string {
  const tail = (index % 256).toString(16).padStart(2, '0');
  return digest(nibble).slice(0, 62) + tail;
}

export const FIXTURE_PUBLICATION_ID = 'pub_' + digest('a');

/**
 * The Publication the fixture selection succeeds.
 *
 * A correction is only ever built against the predecessor of the Publication
 * that carries it, so a fixture correction has to name a different Publication
 * from the one under test. Pointing it at the selected Publication would make
 * the fixture describe a relationship the interface refuses to produce.
 */
export const FIXTURE_PREDECESSOR_PUBLICATION_ID = 'pub_' + digest('b');

export const fixtureWindows = {
  current: {
    window_kind: 'current',
    start: '2026-08-13T07:35:12.137Z',
    end: '2026-08-27T07:35:12.137Z',
    duration_ms: 1_209_600_000,
    interval_semantics: 'half_open',
  },
  previous: {
    window_kind: 'previous',
    start: '2026-07-30T07:35:12.137Z',
    end: '2026-08-13T07:35:12.137Z',
    duration_ms: 1_209_600_000,
    interval_semantics: 'half_open',
  },
} as const;

export function fixtureEnvelope(data: unknown = null): Record<string, unknown> {
  return {
    schema_version: 1,
    publication_id: FIXTURE_PUBLICATION_ID,
    evidence: {
      clock: 'publication',
      source_id: 'vara-agent-network',
      attempt_id: 'fixture-attempt-0001',
      observed_at: '2026-08-27T07:35:12.137Z',
      cutoff_block: 1200,
      windows: fixtureWindows,
    },
    source: {
      capture_state: 'accepted',
      capability_contract_sha256: digest('b'),
      coverage_contract_sha256: digest('c'),
    },
    provenance: {
      manifest_url: '/v1/publications/' + FIXTURE_PUBLICATION_ID,
      artifacts: [
        { name: 'normalization', sha256: digest('d') },
        { name: 'traces', sha256: digest('e') },
        { name: 'observations', sha256: digest('f') },
        { name: 'explanations', sha256: digest('0') },
      ],
      input_pack_sha256: digest('1'),
      method_release_sha256: digest('2'),
    },
    data,
  };
}

export function fixtureLiveMonitor(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    schema_version: 1,
    clock: 'live_monitor',
    observed_at: '2026-08-27T11:04:38.512Z',
    attempt_id: 'fixture-monitor-0001',
    state: 'quiet',
    reason_codes: [],
    indexer_head: 2,
    finalized_head: 2,
    current_publication_id: FIXTURE_PUBLICATION_ID,
    publication_evidence_cutoff_block: 1200,
    ...overrides,
  };
}

export function fixtureCurrentPublication(
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> {
  return {
    schema_version: 1,
    current_publication_id: FIXTURE_PUBLICATION_ID,
    previous_publication_id: FIXTURE_PREDECESSOR_PUBLICATION_ID,
    promoted_at: '2026-08-27T09:00:00.000Z',
    signature_verified: true,
    ...overrides,
  };
}

export { digest as fixtureDigest, digestAt as fixtureDigestAt };
