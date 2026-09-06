import type { RegisteredProgram } from '@/lib/api/activity.ts';
import {
  findSignal,
  RAW_LENS,
  REGISTRY_SNAPSHOT_LENS,
  type ComparisonKind,
  type Signal,
} from '@/lib/api/signals.ts';
import { homeOverviewSignals } from '@/lib/home/overview.ts';

/**
 * What the Control Room reads, declared before anything is read.
 *
 * The dashboard draws shapes rather than sentences, and a shape is a claim. So
 * every series a shape can draw is named here by metric, window and lens, the
 * same discipline `lib/home/overview.ts` applies to the tiles. A Publication
 * that carries more signals does not draw more shapes, and a Publication that
 * carries fewer draws fewer rather than drawing a zero.
 *
 * Three rules hold across everything in this file:
 *
 *   1. **Nothing is ordered by its value.** Every list comes back in the order
 *      the Publication listed it. A dashboard that sorted by size would publish
 *      an order the evidence never had.
 *   2. **Nothing is combined.** No two families are added, and no bar length is
 *      taken against a denominator the caller did not state.
 *   3. **A declaration is not behaviour.** The lifecycle reading below is the
 *      registry's own self-authored status field. It is kept in its own reading,
 *      with its own name, so it can never be drawn as something observed.
 */

/**
 * One declared lifecycle status, and how many applications declared it.
 *
 * The statuses are not listed in this file and never could be: they are
 * whatever strings the captured registry held, read back from the lens of each
 * record. A status this build has never met draws itself; a status the
 * Publication does not carry is simply not drawn.
 */
export type LifecycleDeclaration = {
  readonly status: string;
  readonly count: number;
  readonly seriesId: string;
};

export const LIFECYCLE_LENS_KIND = 'registry_lifecycle';
export const LIFECYCLE_METRIC = 'lifecycle_applications';

export function lifecycleDeclarations(
  signals: readonly Signal[],
): readonly LifecycleDeclaration[] {
  const found: LifecycleDeclaration[] = [];
  for (const signal of signals) {
    if (signal.metric !== LIFECYCLE_METRIC) continue;
    if (signal.windowKind !== 'snapshot') continue;
    if (signal.lens.kind !== LIFECYCLE_LENS_KIND) continue;
    const status = signal.lens.lifecycleStatus;
    if (status === null) continue;
    if (signal.measure.kind !== 'count') continue;
    found.push({ status, count: signal.measure.value, seriesId: signal.seriesId });
  }
  return found;
}

/**
 * How much of this Publication's signal record carries a measurement.
 *
 * This counts records, not applications and not messages. A record with no
 * measurement is a complete, published fact about the capture contract, so it
 * is counted beside the measured ones rather than treated as a gap in them.
 */
export type CoverageCompleteness = {
  readonly measured: number;
  readonly unavailable: number;
  readonly total: number;
};

export function coverageCompleteness(signals: readonly Signal[]): CoverageCompleteness {
  let measured = 0;
  for (const signal of signals) if (signal.state === 'measured') measured += 1;
  return { measured, unavailable: signals.length - measured, total: signals.length };
}

/** One measurement taken in both windows, with the difference the record carries. */
export type WindowComparison = {
  readonly seriesId: string;
  readonly metric: string;
  readonly current: number;
  readonly previous: number;
  readonly absoluteDelta: number;
  readonly comparisonKind: ComparisonKind;
};

/**
 * The comparisons the declared overview already names, in declaration order.
 *
 * Resolution goes through the overview selection rather than through a filter
 * of its own, so the shape and the tile beneath it are always drawn from the
 * same records.
 */
export function windowComparisons(signals: readonly Signal[]): readonly WindowComparison[] {
  const found: WindowComparison[] = [];
  for (const signal of homeOverviewSignals(signals, 'momentum')) {
    if (signal.measure.kind !== 'comparison') continue;
    found.push({
      seriesId: signal.seriesId,
      metric: signal.metric,
      current: signal.measure.current,
      previous: signal.measure.previous,
      absoluteDelta: signal.measure.absoluteDelta,
      comparisonKind: signal.measure.comparisonKind,
    });
  }
  return found;
}

/**
 * The largest declared-owner group against the registry it was counted in.
 *
 * Both parts come from the one published ratio, so the whole and the part are
 * the two figures the Method counted rather than one of them and a total
 * assembled here. It describes self-authored declarations and nothing else.
 */
export type OwnerComposition = {
  readonly largestGroup: number;
  readonly registry: number;
  readonly seriesId: string;
};

export function ownerComposition(signals: readonly Signal[]): OwnerComposition | null {
  const share = findSignal(signals, {
    metric: 'maximum_declared_owner_group_share',
    windowKind: 'snapshot',
    lens: REGISTRY_SNAPSHOT_LENS,
  });
  if (share === null || share.measure.kind !== 'ratio') return null;
  return {
    largestGroup: share.measure.numerator,
    registry: share.measure.denominator,
    seriesId: share.seriesId,
  };
}

/** The queued-message total the Control Room states, or nothing. */
export function observedInteractions(signals: readonly Signal[]): Signal | null {
  return findSignal(signals, {
    metric: 'queued_message_observations',
    windowKind: 'current',
    lens: RAW_LENS,
  });
}

/** The distinct participants the Control Room states, or nothing. */
export function observedParticipants(signals: readonly Signal[]): Signal | null {
  return findSignal(signals, {
    metric: 'distinct_actor_participants',
    windowKind: 'current',
    lens: RAW_LENS,
  });
}

/** The count a measured signal carries, or nothing. A missing count is not a zero. */
export function countOf(signal: Signal | null): number | null {
  if (signal === null || signal.measure.kind !== 'count') return null;
  return signal.measure.value;
}

/**
 * Where an application stands against the two captured windows.
 *
 * Three states, and each of them is a measurement over the captured windows
 * rather than a description of the application. `none` means no Observation in
 * either window names it, which is a result the capture produced, not a missing
 * read and not a judgment about the application.
 */
export type FieldObservedState = 'current' | 'previous_only' | 'none';

export type FieldCell = {
  readonly programId: string;
  /** The handle the registrant declared, which is a registered program's display name. */
  readonly declaredHandle: string;
  /** The registry's own self-authored status string, carried verbatim; null when none was declared. */
  readonly lifecycleStatus: string | null;
  readonly current: number;
  readonly previous: number;
  readonly observed: FieldObservedState;
};

/**
 * Every registered application the capture saw, in the order it listed them.
 *
 * Nothing is dropped and nothing is reordered. An application no Observation
 * names is a cell like any other, because leaving it out would make the field
 * a picture of the observed subset while it was labelled as the registry.
 * Only registered programs are drawn: an observed program the registry never
 * declared has no window record and is not a mark on this wall.
 */
export function registryField(programs: readonly RegisteredProgram[]): readonly FieldCell[] {
  return programs.map((program) => {
    const current = program.activity.current.incidentObservations;
    const previous = program.activity.previous.incidentObservations;
    return {
      programId: program.programId,
      declaredHandle: program.displayName,
      lifecycleStatus: program.lifecycleStatus,
      current,
      previous,
      observed: current > 0 ? 'current' : previous > 0 ? 'previous_only' : 'none',
    };
  });
}

/** How many cells of the field are in each observed state, in a fixed order. */
export const FIELD_OBSERVED_STATES: readonly FieldObservedState[] = [
  'current',
  'previous_only',
  'none',
];

export function fieldStateCounts(
  cells: readonly FieldCell[],
): Readonly<Record<FieldObservedState, number>> {
  const counts = { current: 0, previous_only: 0, none: 0 };
  for (const cell of cells) counts[cell.observed] += 1;
  return counts;
}
