import { compareText } from '../evidence/canonical.js';
import type { NormalizationArtifact } from '../evidence/normalize.js';
import type { IdentitySnapshot } from '../identity/index.js';

export interface IntegerRatio {
  numerator: number;
  denominator: number;
}

export interface LifecycleCount {
  lifecycle_status: string;
  applications: number;
}

export interface PopulationSummary {
  registered_applications: number;
  distinct_declared_owners: number;
  maximum_declared_owner_group_applications: number;
  maximum_owner_group_share: IntegerRatio;
  lifecycle_counts: LifecycleCount[];
  registrations_in_window: {
    current: number;
    previous: number;
  };
  previous_snapshot_state: 'unavailable';
}

type ObservationWindows = NormalizationArtifact['windows'];

function epochMilliseconds(value: string, context: string): bigint {
  if (!/^[0-9]+$/.test(value)) {
    throw new Error(context + ' was not decimal epoch milliseconds');
  }
  return BigInt(value);
}

function isoEpochMilliseconds(value: string, context: string): bigint {
  const parsed = Date.parse(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(context + ' was not a valid safe timestamp');
  }
  return BigInt(parsed);
}

function inHalfOpenWindow(value: bigint, start: bigint, end: bigint): boolean {
  return value >= start && value < end;
}

function windowBounds(
  window: ObservationWindows['current'],
  context: string,
): { start: bigint; end: bigint } {
  const start = isoEpochMilliseconds(window.start, context + '.start');
  const end = isoEpochMilliseconds(window.end, context + '.end');
  if (start >= end) throw new Error(context + ' was not a positive half-open window');
  return { start, end };
}

/**
 * Summarize only the registry snapshot that was actually captured.
 *
 * Registration timestamps can be placed in the two bounded windows, but they
 * cannot reconstruct what the registry population looked like at the prior
 * cutoff. `identity_card_updated_at` is deliberately not consulted here: it is
 * current row state, not a captured expression event.
 */
export function summarizePopulation(
  identity: IdentitySnapshot,
  windows: ObservationWindows,
): PopulationSummary {
  const current = windowBounds(windows.current, 'current window');
  const previous = windowBounds(windows.previous, 'previous window');
  const owners = new Map<string, number>();
  const lifecycle = new Map<string, number>();
  const programs = new Set<string>();
  let currentRegistrations = 0;
  let previousRegistrations = 0;

  for (const declaration of identity.declarations) {
    if (programs.has(declaration.program_id)) {
      throw new Error('Duplicate registry declaration: ' + declaration.program_id);
    }
    programs.add(declaration.program_id);

    const owner = declaration.declared_profile.declared_owner;
    owners.set(owner, (owners.get(owner) ?? 0) + 1);

    const status = declaration.registry_state.lifecycle_status;
    lifecycle.set(status, (lifecycle.get(status) ?? 0) + 1);

    const registeredAt = epochMilliseconds(
      declaration.registry_state.registered_at,
      'registration timestamp for ' + declaration.program_id,
    );
    if (inHalfOpenWindow(registeredAt, current.start, current.end)) {
      currentRegistrations += 1;
    }
    if (inHalfOpenWindow(registeredAt, previous.start, previous.end)) {
      previousRegistrations += 1;
    }
  }

  const registeredApplications = identity.declarations.length;
  const maximumOwnerGroup = Math.max(0, ...owners.values());

  return {
    registered_applications: registeredApplications,
    distinct_declared_owners: owners.size,
    maximum_declared_owner_group_applications: maximumOwnerGroup,
    maximum_owner_group_share: {
      numerator: maximumOwnerGroup,
      denominator: registeredApplications,
    },
    lifecycle_counts: [...lifecycle.entries()]
      .sort(([left], [right]) => compareText(left, right))
      .map(([lifecycle_status, applications]) => ({ lifecycle_status, applications })),
    registrations_in_window: {
      current: currentRegistrations,
      previous: previousRegistrations,
    },
    previous_snapshot_state: 'unavailable',
  };
}
