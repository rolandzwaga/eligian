/**
 * The files outside the program's directory that a program uses: a shared
 * library (`../controls/controls.eligian`) and what that brings along (its
 * layout, stylesheets, host module, images). `eligian dev` watches its own
 * directory whole, and of the rest only these.
 *
 * Found in the text of the files (`programFiles`), which also works while the program does not
 * compile: that is when a change has to be seen.
 */
import * as path from 'node:path';
import { programFiles } from '@eligian/language';

/** Whether `file` lies in `directory`, at any depth. */
export function isInside(directory: string, file: string): boolean {
  const relative = path.relative(directory, file);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** The absolute paths of the files outside the directory of `entry` that it uses. */
export function outsideFiles(entry: string): Set<string> {
  const root = path.dirname(entry);
  return new Set([...programFiles(entry).keys()].filter(file => !isInside(root, file)));
}
