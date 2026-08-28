/**
 * Runtime configuration for the AAN-TV read interface.
 *
 * The base URL is configuration, never a constant. A build of this package
 * carries no endpoint, no Publication and no evidence: with nothing configured
 * it renders the unavailable state and reads nothing.
 */

export const DEFAULT_TIMEOUT_MS = 10_000;

/** Longest a Live Monitor document may go unrefreshed before it reads as stale. */
export const DEFAULT_MONITOR_MAX_AGE_MS = 15 * 60_000;

export type ReadInterfaceConfig =
  | {
    readonly configured: true;
    /** Absolute origin plus optional base path, without a trailing slash. */
    readonly baseUrl: string;
    readonly timeoutMs: number;
    readonly monitorMaxAgeMs: number;
  }
  | {
    readonly configured: false;
    readonly reason: 'not_configured' | 'invalid_base_url';
    readonly detail: string;
  };

/**
 * The dispute intake interface, which is deliberately a separate deployment.
 *
 * Intake accepts private text and optional contact details. It is the only
 * write this package performs, and it is configured with its own base URL so a
 * deployment can put it behind a different origin, a different process and a
 * different retention policy from the public read interface. There is no
 * fallback to the read base URL: with intake unconfigured, the dispute surface
 * explains that submissions are closed and sends nothing anywhere.
 */
export type IntakeInterfaceConfig =
  | {
    readonly configured: true;
    readonly baseUrl: string;
    readonly timeoutMs: number;
  }
  | {
    readonly configured: false;
    readonly reason: 'not_configured' | 'invalid_base_url';
    readonly detail: string;
  };

function positiveInteger(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Shared base-URL rules: absolute, http(s), no query and no fragment. */
function normalizeBaseUrl(
  raw: string,
  name: string,
): { readonly baseUrl: string } | { readonly detail: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { detail: name + ' is not an absolute URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { detail: name + ' must use http or https.' };
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    return { detail: name + ' must not carry a query string or fragment.' };
  }
  return { baseUrl: (parsed.origin + parsed.pathname).replace(/\/+$/, '') };
}

export function resolveIntakeInterfaceConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): IntakeInterfaceConfig {
  const raw = env.AAN_INTAKE_BASE_URL?.trim() ?? '';
  if (raw === '') {
    return {
      configured: false,
      reason: 'not_configured',
      detail: 'AAN_INTAKE_BASE_URL is not set, so dispute intake is closed on this deployment.',
    };
  }

  const normalized = normalizeBaseUrl(raw, 'AAN_INTAKE_BASE_URL');
  if (!('baseUrl' in normalized)) {
    return { configured: false, reason: 'invalid_base_url', detail: normalized.detail };
  }
  return {
    configured: true,
    baseUrl: normalized.baseUrl,
    timeoutMs: positiveInteger(env.AAN_INTAKE_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
  };
}

/**
 * Resolve configuration from an environment record. The record is a parameter
 * so tests configure it directly instead of mutating process state.
 */
export function resolveReadInterfaceConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ReadInterfaceConfig {
  const raw = env.AAN_API_BASE_URL?.trim() ?? '';
  if (raw === '') {
    return {
      configured: false,
      reason: 'not_configured',
      detail: 'AAN_API_BASE_URL is not set, so no read interface is configured.',
    };
  }

  const normalized = normalizeBaseUrl(raw, 'AAN_API_BASE_URL');
  if (!('baseUrl' in normalized)) {
    return { configured: false, reason: 'invalid_base_url', detail: normalized.detail };
  }

  return {
    configured: true,
    baseUrl: normalized.baseUrl,
    timeoutMs: positiveInteger(env.AAN_API_TIMEOUT_MS, DEFAULT_TIMEOUT_MS),
    monitorMaxAgeMs: positiveInteger(env.AAN_MONITOR_MAX_AGE_MS, DEFAULT_MONITOR_MAX_AGE_MS),
  };
}
