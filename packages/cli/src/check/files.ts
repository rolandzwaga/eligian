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
export const expandPatterns = async (patterns: readonly string[], cwd: string): Promise<string[]> =>
  (await matchPatterns(patterns, cwd)).files;

/** The files of `expandPatterns`, and the patterns without one of them */
export async function matchPatterns(
  patterns: readonly string[],
  cwd: string
): Promise<{ readonly files: string[]; readonly unmatched: readonly string[] }> {
  // `!pattern` excludes matches of the other patterns
  const excludes = patterns.filter(p => p.startsWith('!')).map(p => toGlobPath(p.slice(1)));
  const files = new Set<string>();
  const unmatched: string[] = [];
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
    const found = matches.filter(isEligianFile);
    for (const match of found) files.add(path.resolve(match));
    // A file that exists has no match only when another pattern excludes it
    if (found.length === 0 && !stat?.isFile()) unmatched.push(pattern);
  }
  return { files: [...files].filter(isEligianFile).sort(), unmatched };
}

/** What to say about patterns without a file */
export const noMatch = (patterns: readonly string[]): string =>
  `No .eligian files match ${patterns.join(' ')}`;

/**
 * The files a command works on, or why it stops: a pattern that names nothing is a mistake, also
 * next to one that names a file, since the command would skip that program without a word.
 */
export async function inputFiles(
  patterns: readonly string[],
  cwd: string
): Promise<{ readonly files: readonly string[] } | { readonly error: string }> {
  const other = otherFile(patterns, cwd);
  if (other) return { error: other };
  const { files, unmatched } = await matchPatterns(patterns, cwd);
  if (unmatched.length > 0) return { error: noMatch(unmatched) };
  return files.length > 0 ? { files } : { error: noMatch(patterns) };
}

export const isEligianFile = (file: string): boolean => path.extname(file) === '.eligian';

/** What to say when a pattern names an existing file that is not an .eligian file. */
function otherFile(patterns: readonly string[], cwd: string): string | undefined {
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
