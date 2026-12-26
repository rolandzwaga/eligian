/**
 * What Eligius DevTools (spec 062) needs of a build to link to the source: where every action and
 * operation of the served bundle is written, and the marks, which the bundle does not have.
 *
 * A page of its own shape instead of the Eligian map: a fifth of the size, and every file is
 * absolute. The panel reads the operation at the same index as the engine reports.
 */
import type { EligianMap, EligianMapOperation, SourceLocation } from '@eligian/language';
import { inFile } from '../smoke/engine-error-format.js';

/** Index into `files`, line and column (both from 1) */
export type SourcePlace = readonly [file: number, line: number, column: number];

export interface SourceIndex {
  readonly version: 1;
  /** Absolute paths */
  readonly files: readonly string[];
  /** By action id; an operation the compiler added without a place in the source is null */
  readonly actions: Readonly<
    Record<
      string,
      {
        readonly at: SourcePlace | null;
        readonly start: readonly (SourcePlace | null)[];
        readonly end: readonly (SourcePlace | null)[];
      }
    >
  >;
  readonly marks: readonly {
    readonly name: string;
    readonly timeline: string;
    readonly position: number;
    readonly at: SourcePlace | null;
  }[];
}

export function buildSourceIndex(map: EligianMap): SourceIndex {
  const files = new Map<string, number>();
  const place = (location: SourceLocation | undefined): SourcePlace | null => {
    const found = inFile(location, map);
    if (!found) return null;
    let file = files.get(found.file);
    if (file === undefined) {
      file = files.size;
      files.set(found.file, file);
    }
    return [file, found.line, found.column];
  };
  const places = (operations: readonly EligianMapOperation[]) =>
    operations.map(({ location }) => place(location));
  const actions = Object.fromEntries(
    Object.entries(map.actions).map(([id, { location, start, end }]) => [
      id,
      { at: place(location), start: places(start), end: places(end) },
    ])
  );
  const marks = (map.marks ?? []).map(({ name, timelineUri, position, location }) => ({
    name,
    timeline: timelineUri,
    position,
    at: place(location),
  }));
  return { version: 1, files: [...files.keys()], actions, marks };
}
