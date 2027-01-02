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
import { mentionOf, SET_BY_ELIGIUS } from '../utils/mentions.js';
import { programFiles, type ReadText } from '../utils/program-files.js';

const SKIPPED_DIRECTORIES: ReadonlySet<string> = new Set(['node_modules', 'dist', 'out']);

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

/**
 * Tells which class names nothing uses that `program` reaches, or another program below its
 * directory, or one of `others` with a stylesheet of `program`. The other programs are only read
 * when a name is not in the first one.
 */
export function unusedNames(
  program: string,
  read: ReadText,
  {
    separators = '-_',
    isRead = (file: string) => !file.endsWith('.css'),
    others = [] as readonly string[],
    /** What counts of a text */
    partOf = (text: string, _file: string) => text,
  } = {}
): (name: string) => boolean {
  const files = programFiles(program, read);
  let all = false;
  const parts = new Map<string, string>();
  const partOfFile = (file: string, text: string): string => {
    const part = parts.get(file) ?? partOf(text, file);
    parts.set(file, part);
    return part;
  };
  const mentioned = (name: string) => {
    const mention = mentionOf(name, separators);
    return [...files].some(
      ([file, text]) => text !== undefined && isRead(file) && mention.test(partOfFile(file, text))
    );
  };
  return name => {
    if (SET_BY_ELIGIUS.has(name) || mentioned(name)) return false;
    if (all) return true;
    all = true;
    const stylesheets = [...files.keys()].filter(file => file.endsWith('.css'));
    for (const other of others) {
      if (other === program) continue;
      const reached = programFiles(other, read);
      if (!stylesheets.some(file => reached.has(file))) continue;
      for (const [file, text] of reached) files.set(file, text);
    }
    for (const other of programsBelow(path.dirname(program))) programFiles(other, read, files);
    return !mentioned(name);
  };
}
