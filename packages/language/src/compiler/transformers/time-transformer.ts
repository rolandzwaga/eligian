/**
 * Times in the compiler: a time that has no value at compile time is a located error.
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { TimeExpression } from '../../generated/ast.js';
import {
  containsRelativeTime,
  type EventLabelTimes,
  evaluateTime,
} from '../../utils/time-constants.js';
import { RELATIVE_DURATION_MESSAGE } from '../../utils/time-units.js';
import { getSourceLocation } from './source-location.js';

export type { EventLabelTimes };

/**
 * The seconds of a time. `+2s` counts from `previousEventEndTime`; `labels` has the labeled events
 * and marks compiled so far.
 */
export const compileTime = (
  expr: TimeExpression,
  previousEventEndTime: number = 0,
  labels: EventLabelTimes = new Map()
): Effect.Effect<number, TransformError> => {
  const time = evaluateTime(expr, previousEventEndTime, labels);
  return time.error === undefined
    ? Effect.succeed(time.seconds)
    : Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidExpression' as const,
        message: time.error,
        location: getSourceLocation(time.node),
      });
};

/** The seconds of a length: a duration, a delay or a step. A relative time is none, see `message`. */
export const compileLength = (
  expr: TimeExpression,
  labels: EventLabelTimes = new Map(),
  message: string = RELATIVE_DURATION_MESSAGE
): Effect.Effect<number, TransformError> =>
  containsRelativeTime(expr)
    ? Effect.fail({
        _tag: 'TransformError' as const,
        kind: 'InvalidEvent' as const,
        message,
        location: getSourceLocation(expr),
      })
    : compileTime(expr, 0, labels);
