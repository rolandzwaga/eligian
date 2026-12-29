/**
 * The classes of a stylesheet that nothing uses (`css-unused-class`).
 *
 * A class is used when its name is a word in a text the program reaches: the program itself, its
 * libraries, its layout, its host module and what those import. Any mention counts, a comment too:
 * a wrong warning about CSS that works is worse than a missed one, and it gives the author a way to
 * name a class that only a package sets. A name that code puts together (`"card-" + i`,
 * `is-${state}`) counts by its fixed part, and the classes Eligius sets itself are always used.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

/** The text of a file, or undefined when there is none */
export type ReadText = (file: string) => string | undefined;

export const readFromDisk: ReadText = file => {
  try {
    return fs.readFileSync(file, 'utf-8');
  } catch {
    return undefined;
  }
};

/** What Eligius puts on its own elements; `current-menu-item` is NavigationController's default */
const SET_BY_ELIGIUS: ReadonlySet<string> = new Set([
  'eligius-video',
  'eligius-canvas',
  'current-menu-item',
]);

const CODE = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];
const TEXTS: ReadonlySet<string> = new Set(['.eligian', '.html', '.htm', '.svg', '.json', ...CODE]);
const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(['node_modules', 'dist', 'out']);

/** The texts of `file` and of every local file it names, by path. */
export function collectTexts(file: string, read: ReadText, texts: Map<string, string>): void {
  if (texts.has(file)) return;
  const text = read(file);
  if (text === undefined) return;
  texts.set(file, text);
  if (file.endsWith('.json')) return;
  for (const [, named] of text.matchAll(/["'(]([\w@./-]*[./][\w@./-]*)["')]/g)) {
    const target = path.resolve(path.dirname(file), named);
    if (target.split(path.sep).includes('node_modules')) continue;
    // An import in TypeScript may name `./panel`, or `./panel.js` for panel.ts
    const bare = target.replace(/\.jsx?$/, '');
    const candidates = TEXTS.has(path.extname(target))
      ? [target, ...(bare === target ? [] : [`${bare}.ts`, `${bare}.tsx`])]
      : [...CODE.map(extension => target + extension), path.join(target, 'index.ts')];
    for (const candidate of candidates) collectTexts(candidate, read, texts);
  }
}

/** Every .eligian file below a directory: another program may use the same stylesheet. */
function programsBelow(directory: string): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return entry.name.startsWith('.') || SKIPPED_DIRECTORIES.has(entry.name)
        ? []
        : programsBelow(file);
    }
    return entry.name.endsWith('.eligian') ? [file] : [];
  });
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a class name in a text, whole or by the fixed part of a name that is put together. */
function mentionOf(name: string): RegExp {
  const forms = [`(?<![\\w-])${escaped(name)}(?![\\w-])`];
  for (let i = 1; i < name.length - 1; i++) {
    if (name[i] !== '-' && name[i] !== '_') continue;
    forms.push(`(?<![\\w-])${escaped(name.slice(0, i + 1))}(?=["'\`]|\\$\\{)`);
    forms.push(`(?<=["'\`}])${escaped(name.slice(i))}(?![\\w-])`);
  }
  return new RegExp(forms.join('|'));
}

/**
 * Tells which class names nothing uses that `program` or another program below its directory
 * reaches. The other programs are only read when a name is not in the first one.
 */
export function unusedNames(program: string, read: ReadText): (name: string) => boolean {
  const texts = new Map<string, string>();
  collectTexts(program, read, texts);
  let all = false;
  const mentioned = (name: string) => {
    const mention = mentionOf(name);
    return [...texts.values()].some(text => mention.test(text));
  };
  return name => {
    if (SET_BY_ELIGIUS.has(name) || mentioned(name)) return false;
    if (all) return true;
    all = true;
    for (const other of programsBelow(path.dirname(program))) collectTexts(other, read, texts);
    return !mentioned(name);
  };
}
