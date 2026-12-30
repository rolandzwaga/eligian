/**
 * The local files a program reaches: its libraries, layout, stylesheets, host module and media, and
 * what those name in turn.
 *
 * Read from the texts, not from the AST, so it also works while the program does not parse. Any
 * quoted path counts, also in a comment: a file too many does less harm than one too few.
 * (`eligian_project` lists what the program itself imports, by kind, from the AST.)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { moduleFileCandidates, splitAddress } from '@eligian/shared-utils';

/** The text of a file, or undefined when there is none */
export type ReadText = (file: string) => string | undefined;

export const readFromDisk: ReadText = file => {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch {
    return undefined;
  }
};

const isFile = (file: string): boolean =>
  fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

/** Files whose text is of use. All but JSON can name other files. */
const TEXT = /\.(?:eligian|html?|svg|css|json|[cm]?[jt]sx?)$/i;
const JSON_FILE = /\.json$/i;
const EXTENSION = /\.[a-z][a-z\d]{0,7}$/i;
const IN_PACKAGE = /[\\/]node_modules[\\/]/;

/** `"…"`, `'…'`, `` `…` ``, and `url(…)` without quotes */
const QUOTED = /"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`|url\(\s*([^"'()\s]+)\s*\)/g;

/** The paths in a text, as they are written there. */
function* namedPaths(text: string): Generator<string> {
  // A quote that is no quote (`it's`) would shift the pairs of its line: look from each quote on
  const quoted = new RegExp(QUOTED);
  for (let match = quoted.exec(text); match; match = quoted.exec(text)) {
    const named = (match[1] ?? match[2] ?? match[3] ?? match[4])!.trim();
    if (match[4] === undefined) quoted.lastIndex = match.index + 1;
    const { file } = splitAddress(named);
    const isRelative = /^\.\.?\//.test(file);
    if (isRelative || (EXTENSION.test(file) && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(file))) {
      yield file;
    }
  }
}

/**
 * Every file that `entry` reaches, by its absolute path, with the text of a text file. A path with
 * an extension of which there is no file is there too, without a text, when it is written as a
 * relative path. `files` are those of an earlier call, which are not read again.
 */
export function programFiles(
  entry: string,
  read: ReadText = readFromDisk,
  files = new Map<string, string | undefined>()
): Map<string, string | undefined> {
  const work = [entry];
  for (let file = work.pop(); file !== undefined; file = work.pop()) {
    if (files.has(file)) continue;
    const text = TEXT.test(file) ? read(file) : undefined;
    files.set(file, text);
    if (text === undefined || JSON_FILE.test(file)) continue;
    const directory = path.dirname(file);
    for (const named of new Set(namedPaths(text))) {
      const target = path.resolve(directory, named);
      if (IN_PACKAGE.test(target)) continue;
      const isRelative = named.startsWith('.');
      const found = (isRelative ? moduleFileCandidates(target) : [target]).find(candidate =>
        TEXT.test(candidate) ? read(candidate) !== undefined : isFile(candidate)
      );
      if (found !== undefined) work.push(path.normalize(found));
      else if (isRelative && EXTENSION.test(named)) work.push(target);
    }
  }
  return files;
}
