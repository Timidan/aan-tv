/**
 * Measure presentation.
 *
 * A measure is either measured or unavailable. Those are different things, and
 * the difference is the product:
 *
 *   measured zero -> the source responded, the window is exact, and nothing
 *                    was observed inside it;
 *   unavailable   -> there is no measurement, because the channel is outside
 *                    the capture contract or the read did not complete.
 *
 * An unavailable measure never renders as `0`, `None`, `—` or a dimmed blank.
 */

export type Measure =
  | {
    readonly state: 'measured';
    readonly value: number;
    /** Always names the window the value was measured in. */
    readonly scope: string;
  }
  | {
    readonly state: 'unavailable';
    /** Machine reason from the contract, shown alongside the sentence. */
    readonly reasonCode: string;
    readonly reason: string;
  };

export function measured(value: number, scope: string): Measure {
  return { state: 'measured', value, scope };
}

export function unavailableMeasure(reasonCode: string, reason: string): Measure {
  return { state: 'unavailable', reasonCode, reason };
}

/**
 * The one digit-group separator this product uses: U+202F NARROW NO-BREAK
 * SPACE, written here as an escape so the byte is unambiguous in review.
 *
 * The contract is deliberate, and `test/unit/format.test.ts` asserts the exact
 * code point:
 *
 *   - it is chosen, not inherited. `Intl.NumberFormat` groups by machine
 *     locale, so the same Publication would render differently in different
 *     places and a screenshot could not be compared with a recomputed one;
 *   - it does not break. A count is one value, and an ordinary space lets a
 *     line break fall inside a number, which reads as two numbers;
 *   - it is neither a comma nor a period, each of which swaps meaning between
 *     conventions, so a grouped count can never be read as a decimal.
 *
 * It separates digits inside a rendered count only. It is never part of an
 * identifier, and never part of a value that is compared, copied into a
 * command, or sent back to the read interface.
 */
export const DIGIT_GROUP_SEPARATOR = '\u202F';

/**
 * Tabular digits, grouped without locale dependence so the same Publication
 * renders identically everywhere.
 */
export function formatCount(value: number): string {
  const digits = String(Math.trunc(Math.abs(value)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, DIGIT_GROUP_SEPARATOR);
  return (value < 0 ? '-' : '') + grouped;
}

/** Byte totals for input-pack inventories. Never applied to an observation count. */
export function formatBytes(value: number): string {
  return formatCount(value) + ' bytes';
}
