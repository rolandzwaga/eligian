import * as path from 'node:path';
import type { ReadText } from '../utils/program-files.js';
import { parseCSS } from './css-parser.js';

/**
 * The stylesheets of a program, by absolute path: `cssFiles` (relative to it) and the local ones
 * they `@import`, those first. One that is not there is left out: that is reported where it is
 * imported.
 */
export function programStylesheets(
  program: string,
  cssFiles: readonly string[],
  read: ReadText
): string[] {
  const readOrFail = (file: string): string => {
    const text = read(file);
    if (text === undefined) throw new Error(`Cannot read ${file}`);
    return text;
  };
  const files = cssFiles.flatMap(cssFile => {
    const file = path.resolve(path.dirname(program), cssFile);
    const css = read(file);
    if (css === undefined) return [];
    return [...(parseCSS(css, file, { readFile: readOrFail }).importedFiles ?? []), file];
  });
  return [...new Set(files)];
}

/** A file of a package: not the author's to correct */
export const isInPackage = (file: string): boolean => file.split(path.sep).includes('node_modules');
