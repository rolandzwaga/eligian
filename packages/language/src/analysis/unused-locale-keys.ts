/**
 * Translation keys that nothing uses (spec 069 phase 1).
 *
 * As for the classes of a stylesheet (`unusedNames`), any mention counts, in the program, in
 * another one below its directory, in their layouts, data and host modules, and in a comment: a
 * JSON file has no room for a comment that silences a finding. A key that is put together counts
 * by its fixed part (`"menu." + id`).
 */
import * as path from 'node:path';
import { unusedNames } from '../css/unused-classes.js';
import { isDefaultImport, isProgram } from '../generated/ast.js';
import { readLocaleKeys } from '../locales/locales-file.js';
import { isBelow, resolveImportRelativePath } from '../utils/path-utils.js';
import type { Found, Rule, Span } from './rule.js';

const TOKEN = /"(?:\\.|[^"\\])*"|[{}[\]:,]/g;

/** Where the keys of a JSON text are: `a.b.c` → its last part. Arrays have no keys. */
export function jsonKeys(text: string): Map<string, Span> {
  const found = new Map<string, Span>();
  const parents: string[] = [];
  let last: { readonly key: string; readonly at: Span } | undefined;
  let current = '';
  for (const { 0: token, index } of text.matchAll(TOKEN)) {
    if (token === '{' || token === '[') {
      parents.push(current);
      current = '';
    } else if (token === '}' || token === ']') current = parents.pop() ?? '';
    else if (token === ':' && last) {
      const above = parents[parents.length - 1];
      current = above ? `${above}.${last.key}` : last.key;
      if (!found.has(current)) found.set(current, last.at);
    } else if (token !== ',' && token !== ':') {
      last = { key: token.slice(1, -1), at: { offset: index + 1, end: index + token.length - 1 } };
      continue;
    }
    last = undefined;
  }
  return found;
}

export const unusedLocaleKey: Rule = {
  code: 'unused-locale-key',
  severity: 'warning',
  find({ root, document, project: { read } }) {
    if (!isProgram(root)) return [];
    const imported = root.statements.find(node => isDefaultImport(node) && node.type === 'locales');
    if (!imported || !isDefaultImport(imported)) return [];
    const program = document.uri.fsPath;
    const main = resolveImportRelativePath(imported.path, path.dirname(program));
    const text = read(main);
    // A file outside the directory of the program is shared with others
    if (text === undefined || !isBelow(path.dirname(program), main)) return [];
    let locales: ReturnType<typeof readLocaleKeys>;
    try {
      locales = readLocaleKeys(text, main, file => read(file) ?? '');
    } catch {
      return []; // Not JSON: the validation reports it
    }
    const files = [main, ...locales.referencedFiles];
    const isUnused = unusedNames(program, read, {
      separators: '-_.',
      isRead: file => !file.endsWith('.css') && !files.includes(file),
    });
    const places = files.flatMap(file => {
      const content = read(file);
      return content === undefined ? [] : [{ path: file, text: content, keys: jsonKeys(content) }];
    });
    return locales.keys.flatMap(({ id, languageCodes }): Found[] => {
      const [first] = id.split('.');
      // `["menu", id].join(".")`
      if (first !== id && !(isUnused(`"${first}"`) && isUnused(`'${first}'`))) return [];
      if (!isUnused(id)) return [];
      for (const file of places) {
        const at =
          languageCodes.map(code => file.keys.get(`${code}.${id}`)).find(Boolean) ??
          file.keys.get(id);
        if (at) return [{ message: `Nothing uses the translation '${id}'`, at, file }];
      }
      return [];
    });
  },
};
