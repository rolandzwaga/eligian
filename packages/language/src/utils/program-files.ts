/**
 * The local files a program reaches: its libraries, layout, stylesheets, host module and media, and
 * what those name in turn.
 *
 * Read from the texts, not from the AST, so it also works while the program does not parse. Any
 * quoted path counts, also in a comment: a file too many does less harm than one too few. In HTML and
 * CSS the addresses that a browser reads count too, in whatever form they are written.
 * (`eligian_project` lists what the program itself imports, by kind, from the AST.)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { moduleFileCandidates, splitAddress } from '@eligian/shared-utils';
import { cssAddresses } from '../css/css-addresses.js';
import { rewriteHtmlAddresses } from '../html/html-addresses.js';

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

/** Files whose text is of use: they can name other files. */
const TEXT = /\.(?:eligian|html?|svg|css|json|[cm]?[jt]sx?)$/i;
const JSON_FILE = /\.json$/i;
const EXTENSION = /\.[a-z][a-z\d]{0,7}$/i;
const IN_PACKAGE = /[\\/]node_modules[\\/]/;

/** What a JSON file names: a part of the locales in a file of its own */
const REFERENCE = /"\$ref"\s*:\s*"([^"]+)"/g;

/** `"…"`, `'…'`, `` `…` ``, and `url(…)` without quotes */
const QUOTED = /"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`|url\(\s*([^"'()\s]+)\s*\)/g;

const MARKUP = /\.(?:html?|svg)$/i;

function htmlAddresses(html: string): string[] {
  const found: string[] = [];
  rewriteHtmlAddresses(html, address => {
    found.push(address);
    return undefined;
  });
  return found;
}

/** The file of an address, when it can be one of the program. */
function localFile(address: string): string | undefined {
  const { file } = splitAddress(address);
  const isRelative = /^\.\.?\//.test(file);
  return isRelative || (EXTENSION.test(file) && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(file))
    ? file
    : undefined;
}

/** The paths in the text of `of`, as they are written there. */
function* namedPaths(text: string, of: string): Generator<string> {
  if (MARKUP.test(of)) yield* htmlAddresses(text);
  if (/\.css$/i.test(of)) yield* cssAddresses(text).map(({ address }) => address);
  // A quote that is no quote (`it's`) would shift the pairs of its line: look from each quote on
  const quoted = new RegExp(QUOTED);
  for (let match = quoted.exec(text); match; match = quoted.exec(text)) {
    const named = (match[1] ?? match[2] ?? match[3] ?? match[4])!.trim();
    if (match[4] === undefined) quoted.lastIndex = match.index + 1;
    yield named;
    // A piece of HTML for the page
    if (named.includes('<')) yield* htmlAddresses(named);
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
    if (text === undefined) continue;
    const directory = path.dirname(file);
    const paths = JSON_FILE.test(file)
      ? [...text.matchAll(REFERENCE)].map(([, reference]) => splitAddress(reference).file)
      : [...namedPaths(text, file)].map(localFile);
    for (const named of new Set(paths)) {
      if (!named) continue;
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

/** Comments, and the texts that a comment can seem to start in */
const COMMENTS: Readonly<Record<string, RegExp>> = {
  html: /<!--[\s\S]*?-->/g,
  code: /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/.*|\/\*[\s\S]*?\*\//g,
  css: /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g,
};

const withoutComments = (file: string, text: string): string => {
  if (JSON_FILE.test(file)) return text;
  const kind = /\.(?:html?|svg)$/i.test(file) ? 'html' : /\.css$/i.test(file) ? 'css' : 'code';
  return text.replace(COMMENTS[kind], (_comment, kept: unknown) =>
    typeof kept === 'string' ? kept : ' '
  );
};

const pathKey = (file: string): string => {
  const resolved = path.resolve(file);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
};

/**
 * The first of `outputs` that is a file of the program itself, such as its locales: writing it
 * would destroy what the author made. A path that is only in a comment does not count.
 */
export function programFileIn(
  entry: string,
  outputs: readonly string[],
  read: ReadText = readFromDisk
): string | undefined {
  const files = programInputs(entry, read);
  return outputs.find(output => files.has(pathKey(output)));
}

/** The files that the program is made of, by their absolute path (in lower case on Windows). */
export function programInputs(entry: string, read: ReadText = readFromDisk): ReadonlySet<string> {
  const files = programFiles(path.resolve(entry), file => {
    const text = read(file);
    return text === undefined ? undefined : withoutComments(file, text);
  });
  return new Set(
    [...files].flatMap(([file, text]) =>
      text !== undefined || isFile(file) ? [pathKey(file)] : []
    )
  );
}
