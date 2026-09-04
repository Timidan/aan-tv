import {
  findSignal,
  RAW_LENS,
  REGISTRY_SNAPSHOT_LENS,
  type Signal,
  type SignalLensQuery,
} from '@/lib/api/signals.ts';

/**
 * The key-metrics strip on Home.
 *
 * This is the shape every public analytics page opens with: a short row of
 * labelled figures, each with the window it was counted in and, where the
 * Publication carries one, the same figure in the previous window beside it.
 * The labels borrow that grammar on purpose, so a reader who has used any such
 * page reads this one without a legend.
 *
 * What is borrowed is the grammar, not the licence. Nothing here is a total of
 * two families, nothing is ordered by size, and a comparison is the difference
 * between two counted windows and nothing more. Every tile names one series by
 * metric, window and full lens, and a tile whose series the Publication does
 * not carry says so in place of the figure rather than printing a zero.
 */

export type HomeMetricEntry = {
  readonly key: string;
  /** The label a reader sees. Window suffixes are added by the renderer. */
  readonly label: string;
  /** One series for the figure. */
  readonly value: { readonly metric: string; readonly windowKind: string; readonly lens: SignalLensQuery };
  /** One comparison series for the change against the previous window, if any. */
  readonly change: { readonly metric: string; readonly windowKind: string; readonly lens: SignalLensQuery } | null;
  /** Whether the figure is bounded by the current window. */
  readonly windowed: boolean;
  /**
   * Which reading the figure is.
   *
   * Declared and observed are different kinds of fact and are never presented
   * as one, so each tile states its own rather than inheriting the strip's
   * heading. It is written per entry, not derived from the lens: the lens is
   * part of the lookup key and does not map onto a reading.
   */
  readonly reading: 'observed' | 'declared';
};

/** Every series the strip may show, in the order it shows them. */
export const HOME_METRICS: readonly HomeMetricEntry[] = [
  {
    key: 'registered',
    label: 'Registered applications',
    value: { metric: 'registered_applications', windowKind: 'snapshot', lens: REGISTRY_SNAPSHOT_LENS },
    change: { metric: 'registered_applications_change', windowKind: 'current_vs_previous', lens: REGISTRY_SNAPSHOT_LENS },
    windowed: false,
    reading: 'declared',
  },
  {
    key: 'registrations',
    label: 'New registrations',
    value: { metric: 'registrations_with_registered_at_in_window', windowKind: 'current', lens: REGISTRY_SNAPSHOT_LENS },
    change: { metric: 'registrations_with_registered_at_in_window_change', windowKind: 'current_vs_previous', lens: REGISTRY_SNAPSHOT_LENS },
    windowed: true,
    reading: 'declared',
  },
  {
    key: 'messages',
    label: 'Queued messages',
    value: { metric: 'queued_message_observations', windowKind: 'current', lens: RAW_LENS },
    change: { metric: 'queued_message_observations_change', windowKind: 'current_vs_previous', lens: RAW_LENS },
    windowed: true,
    reading: 'observed',
  },
  {
    key: 'participants',
    label: 'Participating applications',
    value: { metric: 'registered_application_participants', windowKind: 'current', lens: RAW_LENS },
    change: { metric: 'registered_application_participants_change', windowKind: 'current_vs_previous', lens: RAW_LENS },
    windowed: true,
    reading: 'observed',
  },
  {
    key: 'pairs',
    label: 'Application pairs',
    value: { metric: 'distinct_directed_application_pairs', windowKind: 'current', lens: RAW_LENS },
    change: { metric: 'distinct_directed_application_pairs_change', windowKind: 'current_vs_previous', lens: RAW_LENS },
    windowed: true,
    reading: 'observed',
  },
  {
    key: 'owners',
    label: 'Declared owners',
    value: { metric: 'distinct_declared_owners', windowKind: 'snapshot', lens: REGISTRY_SNAPSHOT_LENS },
    change: null,
    windowed: false,
    reading: 'declared',
  },
];

export type HomeMetric = {
  readonly entry: HomeMetricEntry;
  readonly signal: Signal | null;
  readonly change: Signal | null;
};

/** The metrics strip resolved against one Publication, in declaration order. */
export function homeMetrics(signals: readonly Signal[]): readonly HomeMetric[] {
  return HOME_METRICS.map((entry) => ({
    entry,
    signal: findSignal(signals, entry.value),
    change: entry.change === null ? null : findSignal(signals, entry.change),
  }));
}

/** Every series id the strip could render for this Publication. */
export function homeMetricSeriesIds(signals: readonly Signal[]): readonly string[] {
  return homeMetrics(signals)
    .flatMap((metric) => [metric.signal, metric.change])
    .filter((signal): signal is Signal => signal !== null)
    .map((signal) => signal.seriesId);
}
