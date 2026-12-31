/**
 * The marks (`mark intro at 5s`) and the notes (`note "Ask" at 5s`) of the program for the source
 * map: they emit nothing, so the Eligian map is the only place where a tool finds them.
 */
import type { Timeline } from '../../generated/ast.js';
import type { MarkIR, NoteIR } from '../types/eligius-ir.js';
import { timelineUri } from './navigate-operations.js';
import { resolveRouteTime } from './route-times.js';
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

/** The same for the notes. */
export function collectNotes(timelines: readonly Timeline[]): readonly NoteIR[] {
  return timelines
    .filter(timeline => timeline.notes.length > 0)
    .flatMap(timeline => {
      const resolved = resolveTimelineTimes(timeline);
      return timeline.notes.flatMap(note => {
        const position = resolveRouteTime(note, resolved);
        return position === undefined
          ? []
          : [
              {
                text: note.text,
                timelineUri: timelineUri(timeline),
                position,
                sourceLocation: getSourceLocation(note),
              },
            ];
      });
    });
}
