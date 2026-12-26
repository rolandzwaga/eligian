/**
 * The marks of the program (`mark intro at 5s`) for the source map: a mark emits nothing, so the
 * Eligian map is the only place where a tool finds its position.
 */
import type { Timeline } from '../../generated/ast.js';
import type { MarkIR } from '../types/eligius-ir.js';
import { timelineUri } from './navigate-operations.js';
import { getSourceLocation } from './source-location.js';
import { resolveTimelineTimes } from './time-resolver.js';

/** Per timeline in the order they are written. One whose time is not known is left out. */
export function collectMarks(timelines: readonly Timeline[]): readonly MarkIR[] {
  return timelines
    .filter(timeline => timeline.marks.length > 0)
    .flatMap(timeline =>
      [...resolveTimelineTimes(timeline).marks].map(([mark, position]) => ({
        name: mark.name,
        timelineUri: timelineUri(timeline),
        position,
        sourceLocation: getSourceLocation(mark),
      }))
    );
}
