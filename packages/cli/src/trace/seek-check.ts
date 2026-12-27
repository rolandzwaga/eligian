/**
 * What the seek check of Eligius DevTools found, in the form a coding agent reads: per difference
 * the element, what the paths show, and the operation behind each value with its place. The words
 * are those of the panel.
 */
import {
  PATH_LABELS,
  type ReportedDifference,
  type ReportedValue,
  type SeekReport,
  type SourceIndex,
  shownValue,
} from '@eligian/devtools/agent';
import { Schema } from 'effect';
import { Call, createPlaces, Place } from './trace.js';

const MAX_DIFFERENCES = 50;

const Value = Schema.Struct({
  /** How the position was reached */
  when: Schema.String,
  value: Schema.String,
  /** The operation that made it so; not there when none did */
  by: Schema.optionalKey(
    Schema.Struct({
      operation: Schema.String,
      action: Schema.String,
      phase: Schema.Literals(['start', 'end']),
      at: Place,
      calledFrom: Schema.optionalKey(Call),
    })
  ),
});

export const SeekCheck = Schema.Struct({
  timeline: Schema.String,
  /** How many were compared */
  positions: Schema.Int,
  elements: Schema.Int,
  /** They keep changing while the presentation is paused */
  notCompared: Schema.optionalKey(Schema.Array(Schema.String)),
  /** 0 when every jump shows what playing shows */
  total: Schema.Int,
  differences: Schema.Array(
    Schema.Struct({
      element: Schema.String,
      /** `class <name>`, `text`, `style` or `visible` */
      what: Schema.String,
      /** The latest one with the difference: the nearest to the cause. The values are of this one */
      position: Schema.Finite,
      earlierPositions: Schema.optionalKey(Schema.Array(Schema.Finite)),
      values: Schema.Array(Value),
    })
  ),
});
export type SeekCheck = typeof SeekCheck.Type;

export function describeSeekCheck(
  report: SeekReport,
  /** Null when the places are not known */
  sources: SourceIndex | null,
  cwd: string
): SeekCheck {
  const { placeOf, callOf } = createPlaces({ sources, cwd });

  const describeValue = (
    difference: ReportedDifference,
    shown: ReportedValue
  ): typeof Value.Type => {
    const { path, by } = shown;
    const route = path === 'route' ? ` "${difference.route}"` : '';
    return {
      when: `${PATH_LABELS[path]}${route}`,
      value: shownValue(difference, shown),
      ...(by
        ? {
            by: {
              operation: by.name,
              action: by.actionName,
              phase: by.phase,
              ...placeOf(by),
              ...(by.calledFrom ? { calledFrom: callOf(by.calledFrom) } : {}),
            },
          }
        : {}),
    };
  };

  const { timeline, positions, elements, restless, differences } = report;
  return {
    timeline,
    positions,
    elements,
    ...(restless.length > 0 ? { notCompared: restless.map(id => `#${id}`) } : {}),
    total: differences.length,
    differences: differences.slice(0, MAX_DIFFERENCES).map(difference => {
      const [position, ...earlier] = difference.positions;
      return {
        element: `#${difference.id}`,
        what: difference.key,
        position,
        ...(earlier.length > 0 ? { earlierPositions: earlier } : {}),
        values: difference.shown.map(shown => describeValue(difference, shown)),
      };
    }),
  };
}
