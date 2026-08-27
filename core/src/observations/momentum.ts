export type MomentumComparisonKind =
  | 'increase'
  | 'decrease'
  | 'unchanged'
  | 'both_zero'
  | 'from_zero';

export interface DefinedRelativeDelta {
  state: 'defined';
  numerator: number;
  denominator: number;
  value: {
    numerator: number;
    denominator: number;
  };
  reason_code: null;
}

export interface UndefinedRelativeDelta {
  state: 'undefined';
  numerator: number;
  denominator: 0;
  value: null;
  reason_code: 'zero_baseline';
}

export interface MomentumComparison {
  state: 'measured';
  current: number;
  previous: number;
  absolute_delta: number;
  comparison_kind: MomentumComparisonKind;
  relative_delta: DefinedRelativeDelta | UndefinedRelativeDelta;
}

function measuredCount(value: number, context: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(context + ' was not a non-negative safe integer');
  }
  return value;
}

function comparisonKind(current: number, previous: number): MomentumComparisonKind {
  if (current === 0 && previous === 0) return 'both_zero';
  if (previous === 0) return 'from_zero';
  if (current > previous) return 'increase';
  if (current < previous) return 'decrease';
  return 'unchanged';
}

/**
 * Compare integer counts without materializing a floating-point percentage.
 * The unreduced delta/baseline pair preserves the exact public derivation. A
 * zero baseline is explicit and cannot be presented as an infinite or 100%
 * change.
 */
export function compareMomentum(currentValue: number, previousValue: number): MomentumComparison {
  const current = measuredCount(currentValue, 'Current momentum value');
  const previous = measuredCount(previousValue, 'Previous momentum value');
  const absoluteDelta = current - previous;
  const relativeDelta: MomentumComparison['relative_delta'] = previous === 0
    ? {
        state: 'undefined',
        numerator: absoluteDelta,
        denominator: 0,
        value: null,
        reason_code: 'zero_baseline',
      }
    : {
        state: 'defined',
        numerator: absoluteDelta,
        denominator: previous,
        value: {
          numerator: absoluteDelta,
          denominator: previous,
        },
        reason_code: null,
      };

  return {
    state: 'measured',
    current,
    previous,
    absolute_delta: absoluteDelta,
    comparison_kind: comparisonKind(current, previous),
    relative_delta: relativeDelta,
  };
}
