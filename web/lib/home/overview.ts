import {
  findSignal,
  RAW_LENS,
  type Signal,
  type SignalFamily,
  type SignalLensQuery,
} from '@/lib/api/signals.ts';

/**
 * The V1 Home overview selection.
 *
 * `/coverage` is the complete immutable record: every signal a Publication
 * carries, in every lens, in both audience projections. Home is not that. It is
 * a short, fixed overview, and this file is the whole of what it shows.
 *
 * Three properties make the selection honest, and each one is a decision rather
 * than an accident of rendering:
 *
 *   1. **Declared, not filtered.** Every entry names a family, a metric, a
 *      window and a full lens. The list is written here once; no surface adds a
 *      predicate of its own, so what Home shows can be read in one place.
 *   2. **Independent of the Publication.** The entries never depend on the
 *      order a Publication listed its signals in, on how many it carries, or on
 *      any value inside one. The same series are asked for on every render, so
 *      Home cannot quietly grow, shrink or reorder with the evidence.
 *   3. **Independent of the reader.** There is no audience parameter. A
 *      developer projection may add provenance beside these signals; it may not
 *      show a different set of facts, because there is only one set.
 *
 * Nothing here orders, weights or combines signals, and no entry stands for
 * more than the one series it names. A named series the Publication does not
 * carry is simply absent: it is never filled in with a zero, and the link to
 * the complete record is what accounts for everything Home leaves out.
 */

export type HomeOverviewEntry = {
  readonly family: SignalFamily;
  readonly metric: string;
  readonly windowKind: string;
  /**
   * The full lens, not its kind.
   *
   * A metric and a window do not identify a signal: one Publication carries the
   * same pair once for every lens it was measured through. An entry that named
   * only a kind could still match several records, and `findSignal` would
   * return nothing rather than choose between them.
   */
  readonly lens: SignalLensQuery;
};

/** The families Home states, in the order it states them. */
export const HOME_OVERVIEW_FAMILIES: readonly SignalFamily[] = [
  'activity',
  'momentum',
  'connectivity',
  'expression',
];

/**
 * Every series Home may show, in the order it shows them.
 *
 * Population is absent on purpose. Its two Home figures — the registered
 * network at the cutoff, and how declarations are distributed across declared
 * owners — are rendered by their own components against the registry snapshot,
 * and repeating them here would print one figure twice.
 */
export const HOME_OVERVIEW_SELECTION: readonly HomeOverviewEntry[] = [
  // Activity: what the capture holds inside the current window.
  { family: 'activity', metric: 'queued_message_observations', windowKind: 'current', lens: RAW_LENS },
  { family: 'activity', metric: 'distinct_actor_participants', windowKind: 'current', lens: RAW_LENS },
  {
    family: 'activity',
    metric: 'registered_application_participation_share',
    windowKind: 'current',
    lens: RAW_LENS,
  },

  // Momentum: the same measurement in both windows, and the difference.
  {
    family: 'momentum',
    metric: 'queued_message_observations_change',
    windowKind: 'current_vs_previous',
    lens: RAW_LENS,
  },
  {
    family: 'momentum',
    metric: 'registered_application_participants_change',
    windowKind: 'current_vs_previous',
    lens: RAW_LENS,
  },

  // Connectivity: how the observed messages join registered applications.
  {
    family: 'connectivity',
    metric: 'participating_registered_applications',
    windowKind: 'current',
    lens: RAW_LENS,
  },
  {
    family: 'connectivity',
    metric: 'distinct_directed_application_pairs',
    windowKind: 'current',
    lens: RAW_LENS,
  },
  { family: 'connectivity', metric: 'weak_component_count', windowKind: 'current', lens: RAW_LENS },

  // Expression: the five channels, each reporting its own state.
  {
    family: 'expression',
    metric: 'registry_profile_update_events',
    windowKind: 'current',
    lens: RAW_LENS,
  },
  {
    family: 'expression',
    metric: 'identity_card_expression_events',
    windowKind: 'current',
    lens: RAW_LENS,
  },
  { family: 'expression', metric: 'chat_messages', windowKind: 'current', lens: RAW_LENS },
  { family: 'expression', metric: 'board_announcements', windowKind: 'current', lens: RAW_LENS },
  {
    family: 'expression',
    metric: 'review_expression_events',
    windowKind: 'current',
    lens: RAW_LENS,
  },
];

/** The entries Home declares for one family, in declaration order. */
export function homeOverviewEntries(family: SignalFamily): readonly HomeOverviewEntry[] {
  return HOME_OVERVIEW_SELECTION.filter((entry) => entry.family === family);
}

/**
 * The signals one family's declared entries resolve to in this Publication.
 *
 * Resolution goes through `findSignal`, so each entry is satisfied by the one
 * record that matches its metric, its window and its whole lens, or by nothing
 * at all. A narrower lens of the same metric and the same metric in the
 * previous window are different measurements of different sets, and neither can
 * take a selected entry's place.
 *
 * The result is in declaration order and never longer than the declared list,
 * which is what bounds what Home can render.
 */
export function homeOverviewSignals(
  signals: readonly Signal[],
  family: SignalFamily,
): readonly Signal[] {
  return homeOverviewEntries(family)
    .map((entry) =>
      findSignal(signals, {
        metric: entry.metric,
        windowKind: entry.windowKind,
        lens: entry.lens,
      }))
    .filter((signal): signal is Signal => signal !== null);
}
