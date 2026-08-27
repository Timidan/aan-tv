import type { NormalizationArtifact } from '../evidence/normalize.js';
import { contentSha256 } from '../evidence/canonical.js';
import type { ObservationWindows } from './types.js';

const WINDOW_DURATION_MS = 14 * 24 * 60 * 60 * 1_000;

export const ObservationMethodV1 = Object.freeze({
  observation_method_version: 'observation-v1' as const,
  window_duration_ms: 1_209_600_000 as const,
  interval_semantics: 'half_open' as const,
  current_window_rule: 'cutoff_minus_14d_to_cutoff' as const,
  previous_window_rule: 'cutoff_minus_28d_to_cutoff_minus_14d' as const,
  event_time_field: 'normalized_event_timestamp' as const,
  block_rule: 'at_or_below_evidence_cutoff' as const,
  registry_snapshot_semantics: 'current_at_capture' as const,
  required_inputs: Object.freeze([
    'accepted_capture',
    'identity-v1',
    'normalization-v1',
  ] as const),
  historical_global_counts: false as const,
  context_edges_count: false as const,
});

export const observationMethodContractSha256 = contentSha256(ObservationMethodV1);

function epoch(value: string, context: string): number {
  const parsed = Date.parse(value);
  if (!Number.isSafeInteger(parsed) || new Date(parsed).toISOString() !== value) {
    throw new Error(context + ' was not a canonical ISO timestamp');
  }
  return parsed;
}

export function assertObservationWindows(
  normalization: NormalizationArtifact,
  cutoffAt: string,
): ObservationWindows {
  const cutoff = epoch(cutoffAt, 'Observation cutoff');
  const currentStart = epoch(normalization.windows.current.start, 'Current window start');
  const currentEnd = epoch(normalization.windows.current.end, 'Current window end');
  const previousStart = epoch(normalization.windows.previous.start, 'Previous window start');
  const previousEnd = epoch(normalization.windows.previous.end, 'Previous window end');

  if (normalization.windows.current.end !== cutoffAt) {
    throw new Error('Observation cutoff must exactly match the captured current-window end');
  }
  if (normalization.observed_at !== cutoffAt) {
    throw new Error('Captured observation time did not match the analytic cutoff');
  }
  if (currentEnd !== cutoff
    || currentEnd - currentStart !== WINDOW_DURATION_MS
    || previousEnd !== currentStart
    || previousEnd - previousStart !== WINDOW_DURATION_MS) {
    throw new Error('Captured windows did not match Observation Method v1');
  }
  if (normalization.windows.current.interval_semantics !== 'half_open'
    || normalization.windows.previous.interval_semantics !== 'half_open'
    || !normalization.windows.current.complete
    || !normalization.windows.previous.complete) {
    throw new Error('Observation Method v1 requires complete half-open windows');
  }

  const counts = { current: 0, previous: 0 };
  for (const observation of normalization.observations) {
    const timestamp = Number(observation.event.timestamp_raw_ms);
    if (!Number.isSafeInteger(timestamp)
      || new Date(timestamp).toISOString() !== observation.event.timestamp_iso) {
      throw new Error('Normalized observation timestamp was inconsistent');
    }
    const within = observation.window_kind === 'current'
      ? timestamp >= currentStart && timestamp < currentEnd
      : timestamp >= previousStart && timestamp < previousEnd;
    if (!within) throw new Error('Normalized observation crossed its half-open window');
    if (observation.event.block_number > normalization.evidence_cutoff_block) {
      throw new Error('Normalized observation exceeded the evidence cutoff block');
    }
    counts[observation.window_kind] += 1;
  }
  for (const kind of ['current', 'previous'] as const) {
    const contract = normalization.windows[kind];
    if (contract.interaction_count !== counts[kind]
      || contract.captured_count !== counts[kind]) {
      throw new Error(kind + ' window count did not match normalized observations');
    }
  }

  return {
    current: {
      window_kind: 'current',
      start: normalization.windows.current.start,
      end: normalization.windows.current.end,
      duration_ms: 1_209_600_000,
      interval_semantics: 'half_open',
    },
    previous: {
      window_kind: 'previous',
      start: normalization.windows.previous.start,
      end: normalization.windows.previous.end,
      duration_ms: 1_209_600_000,
      interval_semantics: 'half_open',
    },
  };
}
