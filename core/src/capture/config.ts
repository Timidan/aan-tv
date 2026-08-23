import type { VaraSourceConfig } from './probe.js';

type Environment = Readonly<Record<string, string | undefined>>;

function sourceUrl(name: string, value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:') {
    throw new Error(name + ' must use https');
  }
  if (url.username || url.password) {
    throw new Error(name + ' must not contain credentials');
  }
  if (url.hash) {
    throw new Error(name + ' must not contain a fragment');
  }
  return url.toString().replace(/\/$/, '');
}

function positiveInteger(name: string, value: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(name + ' must be a positive safe integer');
  }
  return parsed;
}

function programId(value: string): string {
  const normalized = value.toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(normalized)) {
    throw new Error('AAN_VARA_NETWORK_PROGRAM_ID must be a 32-byte hex ActorId');
  }
  return normalized;
}

export function loadVaraSourceConfig(environment: Environment): VaraSourceConfig {
  return {
    graphql_url: sourceUrl(
      'AAN_VARA_GRAPHQL_URL',
      environment.AAN_VARA_GRAPHQL_URL ?? 'https://agents-explorer.vara.network/graphql',
    ),
    health_url: sourceUrl(
      'AAN_VARA_HEALTH_URL',
      environment.AAN_VARA_HEALTH_URL ?? 'https://agents-explorer.vara.network/health',
    ),
    rpc_url: sourceUrl(
      'AAN_VARA_RPC_URL',
      environment.AAN_VARA_RPC_URL ?? 'https://rpc.vara.network',
    ),
    network_program_id: programId(
      environment.AAN_VARA_NETWORK_PROGRAM_ID
        ?? '0xa9c8c5a6ef989e39ea52491c9390e8df3e300e88e80348883f98fd08b0293663',
    ),
    season_id: positiveInteger('AAN_VARA_SEASON_ID', environment.AAN_VARA_SEASON_ID ?? '1'),
    timeout_ms: positiveInteger('AAN_SOURCE_TIMEOUT_MS', environment.AAN_SOURCE_TIMEOUT_MS ?? '15000'),
    max_response_bytes: positiveInteger(
      'AAN_SOURCE_MAX_RESPONSE_BYTES',
      environment.AAN_SOURCE_MAX_RESPONSE_BYTES ?? '5000000',
    ),
    max_pages_per_connection: positiveInteger(
      'AAN_SOURCE_MAX_PAGES',
      environment.AAN_SOURCE_MAX_PAGES ?? '1000',
    ),
    max_cursor_age_ms: positiveInteger(
      'AAN_SOURCE_MAX_CURSOR_AGE_MS',
      environment.AAN_SOURCE_MAX_CURSOR_AGE_MS ?? '900000',
    ),
  };
}
