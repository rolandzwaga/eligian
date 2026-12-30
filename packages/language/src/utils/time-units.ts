/**
 * Time unit conversion — single source of truth.
 *
 * Used by the compiler (time-transformer) to emit Eligius durations and by the
 * evaluator of `time-constants.ts`
 * so that the IDE and the compiler always agree on what a time literal means.
 *
 * @module utils/time-units
 */

/**
 * Convert a time value to seconds based on its unit.
 *
 * Supports the grammar's `TimeUnit`: ms (milliseconds), s (seconds),
 * m (minutes), h (hours). A missing unit means seconds.
 */
export function convertTimeToSeconds(value: number, unit?: string): number {
  switch (unit) {
    case 'ms':
      return value / 1000;
    case 'm':
      return value * 60;
    case 'h':
      return value * 3600;
    default:
      return value; // 's' or no unit
  }
}

/** `left op right`, in seconds; undefined for a division by zero, which every caller reports. */
export function timeArithmetic(op: string, left: number, right: number): number | undefined {
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? undefined : left / right;
    default:
      return undefined;
  }
}

/**
 * Reported (by the IDE validator and the compiler) for a relative time in the
 * duration of an event, a sequence item or a stagger: a duration is a length, so `+2s`
 * has no meaning there.
 */
export const RELATIVE_DURATION_MESSAGE =
  "A duration cannot be a relative time: write 'for 2s', not 'for +2s'";

/** Reported (by the IDE validator and the compiler) for a relative delay of a stagger. */
export const RELATIVE_DELAY_MESSAGE =
  "The delay of a stagger cannot be a relative time: write 'stagger 200ms', not 'stagger +200ms'";

/** How far an arrow key moves a keyboard timeline without a `step` option, in seconds (Eligius' own default). */
export const DEFAULT_KEYBOARD_STEP = 1;

/** Reported (by the IDE validator and the compiler) for a relative `step` header option. */
export const RELATIVE_STEP_MESSAGE =
  "The step of a keyboard timeline cannot be a relative time: write 'step 5s', not 'step +5s'";

/** Reported for a `using scroll` timeline without a `duration` header option. */
export const SCROLL_DURATION_REQUIRED_MESSAGE =
  'A scroll timeline needs a duration: the scroll range maps onto it (e.g. \'using scroll "#scroller" duration 120s\')';
