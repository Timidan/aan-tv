import {
  asArray,
  asInteger,
  asLiteral,
  asNull,
  asNullableString,
  asObject,
  asSha256,
  asString,
  asStringArray,
  field,
  optionalField,
  type JsonObject,
} from './narrow.ts';

/**
 * The five signal families, kept apart.
 *
 * Population, activity, connectivity, expression and momentum are separate
 * measurements of separate things. Nothing here adds them, weights them or
 * reduces them to one figure, because there is no supported way to compare a
 * registry count with a message count and no honest single number to publish.
 *
 * A signal is either measured or unavailable, and an unavailable signal keeps
 * its name and its reason instead of disappearing or rendering as zero.
 */

export type SignalFamily =
  | 'population'
  | 'activity'
  | 'connectivity'
  | 'expression'
  | 'momentum';

export const SIGNAL_FAMILY_ORDER: readonly SignalFamily[] = [
  'population',
  'activity',
  'connectivity',
  'expression',
  'momentum',
];

export const SIGNAL_FAMILIES: readonly SignalFamily[] = SIGNAL_FAMILY_ORDER;

/** What each family measures, and the boundary that keeps it honest. */
export const SIGNAL_FAMILY_TEXT: Readonly<
  Record<SignalFamily, { readonly label: string; readonly meaning: string }>
> = {
  population: {
    label: 'Population',
    meaning:
      'How many applications the registry declared at the capture cutoff, and how those declarations are distributed across declared owners. It counts declarations, not behaviour.',
  },
  activity: {
    label: 'Activity',
    meaning:
      'How many queued-message Observations the capture holds inside a window, and how many distinct participants they name. A queued message is an observation, not a completed action.',
  },
  connectivity: {
    label: 'Connectivity',
    meaning:
      'How the observed queued messages join registered applications to one another inside a window. It describes observed structure, not coordination or quality.',
  },
  expression: {
    label: 'Expression',
    meaning:
      'Registry profile updates, identity cards, chat, announcements and reviews. These channels are outside the capture contract, so this family reports why it has no measurement.',
  },
  momentum: {
    label: 'Momentum',
    meaning:
      'The same measurement taken in the current window and in the previous one, and the difference between them. It is a direction between two windows, not a trend or a forecast.',
  },
};

/**
 * The lens a signal was measured through.
 *
 * A lens is part of a signal's identity, not decoration. One Publication
 * carries `queued_message_observations` in the same window several times over:
 * once for every observation in it, once per upstream origin, and once per
 * declared-owner relation. They are different measurements of different sets,
 * so the qualifier the contract supplies is kept beside the kind rather than
 * discarded, and a surface that shows two of them has to say which is which.
 */
export type SignalLens = {
  readonly kind: string;
  /** The upstream origin this lens narrows to, when it narrows to one. */
  readonly origin: string | null;
  /** The declared-owner relation this lens narrows to, when it narrows to one. */
  readonly relation: string | null;
  /** The declared lifecycle status this lens narrows to, when it narrows to one. */
  readonly lifecycleStatus: string | null;
};

/**
 * The two lenses that carry a complete account rather than a subset of one.
 *
 * `raw` is every observation the window holds; `registry_snapshot` is every
 * declaration the registry held at the cutoff. Every other lens names a
 * narrower set, and a surface must not present one of those as the total.
 */
export const TOTAL_LENS_KINDS: readonly string[] = ['raw', 'registry_snapshot'];

export function isTotalLens(lens: SignalLens): boolean {
  return TOTAL_LENS_KINDS.includes(lens.kind);
}

/** A lens named in a lookup. Omitted qualifiers are not matched against. */
export type SignalLensQuery = {
  readonly kind: string;
  readonly origin?: string;
  readonly relation?: string;
  readonly lifecycleStatus?: string;
};

/** The lens an activity, connectivity or expression total is published under. */
export const RAW_LENS: SignalLensQuery = { kind: 'raw' };

/** The lens a registry population or concentration total is published under. */
export const REGISTRY_SNAPSHOT_LENS: SignalLensQuery = { kind: 'registry_snapshot' };

function words(value: string): string {
  return value.split('_').join(' ');
}

/**
 * How a lens reads out loud.
 *
 * Every rendered signal carries one of these, so two values of one metric can
 * never look like the same figure counted twice. A lens kind this build has not
 * met still names itself, with whatever qualifier it supplied, rather than
 * falling back to a blank.
 */
export function signalLensLabel(lens: SignalLens): string {
  if (lens.kind === 'raw') return 'Every observation in the window';
  if (lens.kind === 'registry_snapshot') return 'The registry at the capture cutoff';
  if (lens.kind === 'different_declared_owner') return 'Between different declared owners';
  if (lens.kind === 'upstream_origin' && lens.origin !== null) {
    return 'Upstream origin ' + words(lens.origin);
  }
  if (lens.kind === 'declared_owner_relation' && lens.relation !== null) {
    return 'Declared owners ' + words(lens.relation);
  }
  if (lens.kind === 'registry_lifecycle' && lens.lifecycleStatus !== null) {
    return 'Declared lifecycle status ' + lens.lifecycleStatus;
  }
  const qualifier = lens.origin ?? lens.relation ?? lens.lifecycleStatus;
  return qualifier === null ? words(lens.kind) : words(lens.kind) + ' ' + words(qualifier);
}

/** Where the value came from and what was left out of it. */
export type SignalDerivation = {
  readonly ruleName: string;
  readonly ruleVersion: string;
  readonly universe: string;
  readonly endpointScope: string | null;
  readonly origin: string | null;
  readonly declaredOwnerRelation: string | null;
  /**
   * Null on an unavailable signal, and null is not zero.
   *
   * Accounting is discriminated by state: a measured record carries integer
   * counts, an unavailable record carries neither. Keeping the null in the type
   * is what stops a surface subtracting one from the other.
   */
  readonly candidateCount: number | null;
  readonly includedCount: number | null;
  readonly exclusions: readonly { readonly reasonCode: string; readonly count: number }[];
  readonly candidateSetSha256: string;
};

export type SignalMeasure =
  | { readonly kind: 'count'; readonly value: number }
  | { readonly kind: 'ratio'; readonly numerator: number; readonly denominator: number }
  | {
    readonly kind: 'comparison';
    readonly current: number;
    readonly previous: number;
    readonly absoluteDelta: number;
    readonly comparisonKind: ComparisonKind;
    readonly relativeDelta:
      | { readonly state: 'defined'; readonly numerator: number; readonly denominator: number }
      | { readonly state: 'undefined'; readonly reasonCode: string };
    readonly membershipChange:
      | { readonly entered: number; readonly retained: number; readonly exited: number }
      | null;
  }
  | { readonly kind: 'unavailable' };

export type ComparisonKind = 'increase' | 'decrease' | 'unchanged' | 'both_zero' | 'from_zero';

export const COMPARISON_KINDS: readonly ComparisonKind[] = [
  'increase',
  'decrease',
  'unchanged',
  'both_zero',
  'from_zero',
];

/**
 * How a comparison is said out loud.
 *
 * Every sentence is about two counted windows and nothing else. None of them
 * says growth, decline, trend, momentum of a network, or anything about why the
 * two numbers differ.
 */
export const COMPARISON_TEXT: Readonly<Record<ComparisonKind, string>> = {
  increase: 'The current window holds more than the previous window.',
  decrease: 'The current window holds fewer than the previous window.',
  unchanged: 'Both windows hold the same count.',
  both_zero: 'Both windows hold none. Neither is a failed read.',
  from_zero: 'The previous window held none, so there is no baseline to divide by.',
};

export type SignalState = 'measured' | 'unavailable';

export const SIGNAL_STATES: readonly SignalState[] = ['measured', 'unavailable'];

export type Signal = {
  readonly seriesId: string;
  readonly observationId: string;
  readonly signalSha256: string;
  readonly family: SignalFamily;
  readonly metric: string;
  readonly windowKind: string;
  readonly lens: SignalLens;
  readonly state: SignalState;
  readonly measure: SignalMeasure;
  readonly reasonCodes: readonly string[];
  readonly evidenceRefs: readonly string[];
  readonly derivation: SignalDerivation;
};

/**
 * One accounting count, read against the state that governs it.
 *
 * The contract discriminates on `state`: a measured record carries integers and
 * an unavailable record carries null for both. Reading each side explicitly is
 * what makes a record that mixes them a contract error instead of a number a
 * surface would go on to subtract.
 */
function readAccountingCount(
  accounting: Record<string, unknown>,
  key: 'candidate_count' | 'included_count',
  state: SignalState,
  path: string,
): number | null {
  const value = field(accounting, key, path + '.accounting');
  const at = path + '.accounting.' + key;
  return state === 'measured' ? asInteger(value, at) : asNull(value, at);
}

function parseDerivation(
  source: Record<string, unknown>,
  path: string,
  state: SignalState,
): SignalDerivation {
  const rule = asObject(field(source, 'derivation_rule', path), path + '.derivation_rule');
  const filter = asObject(field(source, 'filter', path), path + '.filter');
  const accounting = asObject(field(source, 'accounting', path), path + '.accounting');
  return {
    ruleName: asString(field(rule, 'name', path + '.derivation_rule'), path + '.derivation_rule.name'),
    ruleVersion: asString(
      field(rule, 'version', path + '.derivation_rule'),
      path + '.derivation_rule.version',
    ),
    universe: asString(field(filter, 'universe', path + '.filter'), path + '.filter.universe'),
    endpointScope: asNullableString(
      field(filter, 'endpoint_scope', path + '.filter'),
      path + '.filter.endpoint_scope',
    ),
    origin: asNullableString(field(filter, 'origin', path + '.filter'), path + '.filter.origin'),
    declaredOwnerRelation: asNullableString(
      field(filter, 'declared_owner_relation', path + '.filter'),
      path + '.filter.declared_owner_relation',
    ),
    candidateCount: readAccountingCount(accounting, 'candidate_count', state, path),
    includedCount: readAccountingCount(accounting, 'included_count', state, path),
    exclusions: asArray(
      field(accounting, 'exclusions', path + '.accounting'),
      path + '.accounting.exclusions',
    ).map((entry, index) => {
      const entryPath = path + '.accounting.exclusions[' + String(index) + ']';
      const record = asObject(entry, entryPath);
      return {
        reasonCode: asString(field(record, 'reason_code', entryPath), entryPath + '.reason_code'),
        count: asInteger(field(record, 'count', entryPath), entryPath + '.count'),
      };
    }),
    candidateSetSha256: asSha256(
      field(source, 'candidate_set_sha256', path),
      path + '.candidate_set_sha256',
    ),
  };
}

function parseMeasure(value: unknown, path: string): SignalMeasure {
  const source = asObject(value, path);
  const kind = asLiteral(
    field(source, 'kind', path),
    ['count', 'ratio', 'comparison', 'unavailable'] as const,
    path + '.kind',
  );
  if (kind === 'unavailable') return { kind };
  if (kind === 'count') {
    return { kind, value: asInteger(field(source, 'value', path), path + '.value') };
  }
  if (kind === 'ratio') {
    const ratio = asObject(field(source, 'value', path), path + '.value');
    return {
      kind,
      numerator: asInteger(field(ratio, 'numerator', path + '.value'), path + '.value.numerator'),
      denominator: asInteger(
        field(ratio, 'denominator', path + '.value'),
        path + '.value.denominator',
      ),
    };
  }

  const relative = asObject(field(source, 'relative_delta', path), path + '.relative_delta');
  const relativeState = asLiteral(
    field(relative, 'state', path + '.relative_delta'),
    ['defined', 'undefined'] as const,
    path + '.relative_delta.state',
  );
  const membership = field(source, 'membership_change', path);
  return {
    kind,
    current: asInteger(field(source, 'current', path), path + '.current'),
    previous: asInteger(field(source, 'previous', path), path + '.previous'),
    absoluteDelta: asInteger(field(source, 'absolute_delta', path), path + '.absolute_delta'),
    comparisonKind: asLiteral(
      field(source, 'comparison_kind', path),
      COMPARISON_KINDS,
      path + '.comparison_kind',
    ),
    relativeDelta: relativeState === 'defined'
      ? {
        state: relativeState,
        numerator: asInteger(
          field(relative, 'numerator', path + '.relative_delta'),
          path + '.relative_delta.numerator',
        ),
        denominator: asInteger(
          field(relative, 'denominator', path + '.relative_delta'),
          path + '.relative_delta.denominator',
        ),
      }
      : {
        state: relativeState,
        reasonCode: asString(
          field(relative, 'reason_code', path + '.relative_delta'),
          path + '.relative_delta.reason_code',
        ),
      },
    membershipChange: membership === null ? null : parseMembershipChange(
      membership,
      path + '.membership_change',
    ),
  };
}

function parseMembershipChange(
  value: unknown,
  path: string,
): { readonly entered: number; readonly retained: number; readonly exited: number } {
  const source = asObject(value, path);
  return {
    entered: asInteger(field(source, 'entered', path), path + '.entered'),
    retained: asInteger(field(source, 'retained', path), path + '.retained'),
    exited: asInteger(field(source, 'exited', path), path + '.exited'),
  };
}

function parseLens(value: unknown, path: string): SignalLens {
  const source = asObject(value, path);
  return {
    kind: asString(field(source, 'kind', path), path + '.kind'),
    origin: lensQualifier(source, 'origin', path),
    relation: lensQualifier(source, 'relation', path),
    lifecycleStatus: lensQualifier(source, 'lifecycle_status', path),
  };
}

function lensQualifier(source: JsonObject, key: string, path: string): string | null {
  const value = optionalField(source, key);
  return value === undefined ? null : asNullableString(value, path + '.' + key);
}

export function parseSignal(value: unknown, path: string): Signal {
  const source = asObject(value, path);
  // State is read before the accounting and the measure, because it is what
  // says which shape either of them is allowed to have.
  const state = asLiteral(field(source, 'state', path), SIGNAL_STATES, path + '.state');
  return {
    seriesId: asString(field(source, 'signal_series_id', path), path + '.signal_series_id'),
    observationId: asString(
      field(source, 'signal_observation_id', path),
      path + '.signal_observation_id',
    ),
    signalSha256: asSha256(field(source, 'signal_sha256', path), path + '.signal_sha256'),
    family: asLiteral(field(source, 'family', path), SIGNAL_FAMILIES, path + '.family'),
    metric: asString(field(source, 'metric', path), path + '.metric'),
    windowKind: asString(field(source, 'window_kind', path), path + '.window_kind'),
    lens: parseLens(field(source, 'lens', path), path + '.lens'),
    state,
    measure: parseMeasure(field(source, 'measure', path), path + '.measure'),
    reasonCodes: asStringArray(field(source, 'reason_codes', path), path + '.reason_codes'),
    evidenceRefs: asStringArray(field(source, 'evidence_refs', path), path + '.evidence_refs'),
    derivation: parseDerivation(source, path, state),
  };
}

export function parseSignals(value: unknown, path: string): readonly Signal[] {
  return asArray(value, path).map((entry, index) =>
    parseSignal(entry, path + '[' + String(index) + ']'));
}

/** Signals of one family, in the order the Publication listed them. */
export function signalsOfFamily(
  signals: readonly Signal[],
  family: SignalFamily,
): readonly Signal[] {
  return signals.filter((signal) => signal.family === family);
}

/** One signal named by metric, window and lens. */
export type SignalQuery = {
  readonly metric: string;
  readonly windowKind: string;
  readonly lens: SignalLensQuery;
};

function matchesLens(lens: SignalLens, query: SignalLensQuery): boolean {
  if (lens.kind !== query.kind) return false;
  if (query.origin !== undefined && lens.origin !== query.origin) return false;
  if (query.relation !== undefined && lens.relation !== query.relation) return false;
  if (query.lifecycleStatus !== undefined && lens.lifecycleStatus !== query.lifecycleStatus) {
    return false;
  }
  return true;
}

/**
 * The one signal a query names, or nothing.
 *
 * A metric and a window do not identify a signal: one Publication carries the
 * same pair under several lenses, and picking whichever came first would put a
 * subset on a surface labelled as the total. The lens is therefore required,
 * and a query that still matches more than one record returns nothing rather
 * than choosing. A missing signal is never a zero.
 */
export function findSignal(signals: readonly Signal[], query: SignalQuery): Signal | null {
  const matches = signals.filter((signal) =>
    signal.metric === query.metric
    && signal.windowKind === query.windowKind
    && matchesLens(signal.lens, query.lens));
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

/**
 * The three counts behind a measured signal, or nothing.
 *
 * An unavailable signal carries null accounting. Returning nothing here is what
 * keeps a surface from subtracting one null from another and rendering the
 * result as a count of excluded candidates.
 */
export function countedAccounting(signal: Signal): {
  readonly candidateCount: number;
  readonly includedCount: number;
  readonly excludedCount: number;
} | null {
  const { candidateCount, includedCount } = signal.derivation;
  if (candidateCount === null || includedCount === null) return null;
  return { candidateCount, includedCount, excludedCount: candidateCount - includedCount };
}

/**
 * The metric name as a reader meets it.
 *
 * The contract name stays visible beside it on developer surfaces; this is the
 * sentence-case reading, derived rather than hand-listed so a new metric names
 * itself instead of falling back to a blank.
 */
export function metricLabel(metric: string): string {
  const words = metric.split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
