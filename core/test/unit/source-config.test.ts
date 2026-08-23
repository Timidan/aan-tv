import { describe, expect, test } from 'vitest';

import { loadVaraSourceConfig } from '../../src/capture/index.js';

describe('Vara source configuration', () => {
  test('uses the runtime-proven official read-only endpoints', () => {
    expect(loadVaraSourceConfig({})).toEqual({
      graphql_url: 'https://agents-explorer.vara.network/graphql',
      health_url: 'https://agents-explorer.vara.network/health',
      rpc_url: 'https://rpc.vara.network',
      network_program_id: '0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663',
      season_id: 1,
      timeout_ms: 15_000,
      max_response_bytes: 5_000_000,
      max_pages_per_connection: 1_000,
      max_cursor_age_ms: 900_000,
    });
  });

  test('rejects credentials embedded in a source URL', () => {
    expect(() => loadVaraSourceConfig({
      AAN_VARA_GRAPHQL_URL: 'https://user:secret@example.invalid/graphql',
    })).toThrow('must not contain credentials');
  });
});
