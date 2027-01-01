/**
 * Files that no program uses (spec 069 phase 3): layouts, stylesheets, locales, captions, pictures,
 * sound and video below the directory of a program. A library that nobody imports is meant for
 * others, and so is a page of its own.
 *
 * Silent when it is not certain: a file whose name is in any other text of the folder (a README, a
 * script, a page), one out of a directory whose name is in a quoted text by itself
 * (`"./img/" + name`), and one whose extension is (`name + ".png"`).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { extensionOf, fileType, parseJsonFile } from '@eligian/shared-utils';
import { readLocaleKeys } from '../locales/locales-file.js';
import { programFiles, type ReadText } from '../utils/program-files.js';
import type { ProjectRule } from './rule.js';

const SKIPPED: ReadonlySet<string> = new Set(['node_modules', 'dist', 'out', 'build', 'coverage']);
const KINDS: ReadonlySet<string> = new Set(['image', 'video', 'audio', 'captions']);
/** What can name a file without being part of a program */
const TEXT = /\.(?:md|mdx|txt|html?|json|jsonc|[cm]?[jt]sx?|vue|svelte|ya?ml|toml|xml|sh|py)$/i;
/** More texts than this is no presentation but something large around it, of which too little is known */
const MOST_TEXTS = 2000;

/** Every file below a directory, without what is built or installed */
function filesBelow(directory: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const names = new Set(entries.map(({ name }) => name));
  // What `--bundle` wrote
  if (names.has('index.html') && names.has('bundle.js')) return [];
  return entries.flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (!entry.isDirectory()) return entry.name.startsWith('.') ? [] : [file];
    return entry.name.startsWith('.') || SKIPPED.has(entry.name) ? [] : filesBelow(file);
  });
}

function isLocales(file: string, text: string): boolean {
  try {
    const { keys } = readLocaleKeys(text, file, () => '{}');
    const languages = Object.keys(parseJsonFile(text) as object);
    return keys.length > 0 && languages.every(code => /^[a-z]{2,3}-[A-Z]{2}$/.test(code));
  } catch {
    return false;
  }
}

/** Whether only a program of Eligian can have a use for it */
function isOfProgram(file: string, read: ReadText): boolean {
  const extension = extensionOf(file);
  if (extension === 'css') return true;
  if (KINDS.has(fileType(file)?.kind ?? '')) return true;
  if (extension === 'html') return !/<!doctype|<html\b/i.test(read(file) ?? '<html');
  return extension === 'json' && isLocales(file, read(file) ?? '');
}

const QUOTED = /"([^"\n]*)"|'([^'\n]*)'|`([^`\n]*)`/g;

/** The quoted texts that can be the start or the end of an address that is put together */
function partsOf(text: string): readonly string[] {
  return [...text.matchAll(QUOTED)]
    .map(match => match[1] ?? match[2] ?? match[3] ?? '')
    .flatMap(quoted => quoted.split(/\$\{[^}]*\}|\{\{[^}]*\}\}/))
    .filter(Boolean);
}

/** What looks like a file name; `<b>a.png` and `a.png.` are found too */
const FILE_NAME = /[\w-][\w.-]*\.[a-z0-9]+/gi;
const PLAIN_NAME = /^[\w-][\w.-]*$/;

export const unusedFile: ProjectRule = {
  code: 'unused-file',
  severity: 'warning',
  needsProject: true,
  findIn({ project, folders }) {
    // In the editor a program can be newer than its file, or not have one yet
    const open = new Map(
      [...project.files.values()].map(({ document: { uri, textDocument } }) => [
        uri.fsPath,
        textDocument.getText(),
      ])
    );
    const read: ReadText = file => open.get(file) ?? project.read(file);
    const all = [...new Set(folders.flatMap(filesBelow))];
    const sources = [
      ...new Set([...all.filter(file => file.endsWith('.eligian')), ...open.keys()]),
    ];
    const homes = new Set(sources.map(file => path.dirname(file)));
    const isNearProgram = (file: string): boolean => {
      const directory = path.dirname(file);
      return homes.has(directory) || (directory !== file && isNearProgram(directory));
    };

    // Also of programs that are not checked
    const reached = new Map<string, string | undefined>();
    for (const source of sources) programFiles(source, read, reached);
    const candidates = all.filter(
      file => !reached.has(file) && isNearProgram(file) && isOfProgram(file, read)
    );
    if (candidates.length === 0) return [];

    const parts = [...reached].flatMap(([file, text]) =>
      text === undefined || file.endsWith('.css')
        ? []
        : partsOf(text).map(part => ({ part, home: path.dirname(file) }))
    );
    const ends = new Set(parts.map(({ part }) => part.replace(/^\./, '')));
    const starts = [
      ...new Set(
        parts
          .filter(({ part }) => part.includes('/'))
          .map(({ part, home }) => path.join(home, part))
      ),
    ];
    const isPutTogether = (file: string) =>
      ends.has(extensionOf(file)) || starts.some(start => file !== start && file.startsWith(start));
    const unknown = candidates.filter(file => !isPutTogether(file));
    if (unknown.length === 0) return [];

    const texts = all.filter(
      file =>
        TEXT.test(file) &&
        !candidates.includes(file) &&
        // What a part of a program names is known already; a JSON file is not read for it
        (!reached.has(file) || !/\.(?:css|html?)$/i.test(file))
    );
    if (texts.length > MOST_TEXTS) return [];
    const elsewhere = texts.map(file => read(file) ?? '');
    const words = new Set(elsewhere.flatMap(text => text.match(FILE_NAME) ?? []));
    const isNamed = (name: string) =>
      words.has(name) ||
      // `my picture.png`
      (!PLAIN_NAME.test(name) && elsewhere.some(text => text.includes(name)));
    return unknown
      .filter(file => !isNamed(path.basename(file)))
      .map(file => ({
        message: 'No program in this folder uses this file',
        at: { offset: 0, end: 0 },
        file: { path: file, text: '' },
      }));
  },
};
