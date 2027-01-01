/**
 * The file helpers of `eligian check`, kept apart from the check command so that a module that
 * only needs to find `.eligian` files does not load the compiler (spec 059 Phase 2, FR-002).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { scanProgram } from '@eligian/shared-utils/program-scan';
import { escapePath, glob } from 'tinyglobby';

/** Whether a source is a library file (`library name` after any comments). */
export const isLibrary = (source: string): boolean => scanProgram(source).library;

/**
 * Expand patterns to .eligian files; other files are left out (`otherFile` names one that was
 * asked for). A pattern naming an existing file is that file; a directory means every .eligian
 * file below it; anything else is a glob (`examples/**\/*.eligian`). A pattern starting with
 * `!` excludes the files it matches. node_modules is skipped.
 */
export async function expandPatterns(patterns: readonly string[], cwd: string): Promise<string[]> {
  // `!pattern` excludes matches of the other patterns
  const excludes = patterns.filter(p => p.startsWith('!')).map(p => toGlobPath(p.slice(1)));
  const files = new Set<string>();
  for (const pattern of patterns.filter(p => !p.startsWith('!'))) {
    const absolute = path.resolve(cwd, pattern);
    const stat = fs.statSync(absolute, { throwIfNoEntry: false });
    if (stat?.isFile() && excludes.length === 0) {
      files.add(absolute);
      continue;
    }
    // What exists is taken as it is written: `demo (1)` is not a glob
    const existing = stat && escapePath(toGlobPath(path.relative(cwd, absolute)));
    const globPattern = stat?.isDirectory()
      ? `${existing || '.'}/**/*.eligian`
      : (existing ?? toGlobPath(pattern));
    const matches = await glob(globPattern, {
      cwd,
      absolute: true,
      onlyFiles: true,
      ignore: ['**/node_modules/**', ...excludes],
    });
    for (const match of matches) files.add(path.resolve(match));
  }
  return [...files].filter(isEligianFile).sort();
}

export const isEligianFile = (file: string): boolean => path.extname(file) === '.eligian';

/** What to say when a pattern names an existing file that is not an .eligian file. */
export function otherFile(patterns: readonly string[], cwd: string): string | undefined {
  const other = patterns.find(
    pattern =>
      !isEligianFile(pattern) &&
      fs.statSync(path.resolve(cwd, pattern), { throwIfNoEntry: false })?.isFile()
  );
  return other === undefined ? undefined : `${other} is not an .eligian file`;
}

/**
 * Whether the patterns stand for a whole project: a directory or a glob, and not one file by its
 * name. Only then is it certain that nobody uses a library's action; and only of a directory that
 * nobody uses a picture in it.
 */
export function projectOf(
  patterns: readonly string[],
  cwd: string
): { readonly scope: 'file' | 'project'; readonly folders: readonly string[] } {
  const included = patterns
    .filter(pattern => !pattern.startsWith('!'))
    .map(pattern => path.resolve(cwd, pattern))
    .map(file => ({ file, stat: fs.statSync(file, { throwIfNoEntry: false }) }));
  return {
    scope: included.some(({ stat }) => !stat?.isFile()) ? 'project' : 'file',
    folders: included.filter(({ stat }) => stat?.isDirectory()).map(({ file }) => file),
  };
}

/** Globs use forward slashes, also on Windows. */
export const toGlobPath = (p: string) => p.split(path.sep).join('/');
