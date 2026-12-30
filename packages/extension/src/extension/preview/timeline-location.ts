/**
 * Where a timeline is declared in an .eligian source, for diagnostics the
 * preview reports at runtime (Feature 049: scroll container checks).
 */

import { timelineHeader } from '@eligian/shared-utils/program-scan';

export interface LineRange {
  readonly line: number;
  readonly startCharacter: number;
  readonly endCharacter: number;
}

/**
 * The 0-based range of `timeline "<name>"` in `text`, or undefined when no
 * timeline with that name is declared.
 */
export function findTimelineHeader(text: string, name: string): LineRange | undefined {
  const header = timelineHeader(text, name);
  if (header === undefined) return undefined;
  const before = text.slice(0, header.start).split('\n');
  const startCharacter = before[before.length - 1]!.length;
  const [firstLine] = text.slice(header.start, header.end).split(/\r?\n/);
  return {
    line: before.length - 1,
    startCharacter,
    endCharacter: startCharacter + firstLine!.length,
  };
}
