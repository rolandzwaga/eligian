/** The rules in the stylesheets of a program, also the ones those `@import`. */
import * as path from 'node:path';
import postcss from 'postcss';
import { type ReadText, readFromDisk } from '../utils/program-files.js';
import { parseCSS } from './css-parser.js';
import { programStylesheets } from './program-stylesheets.js';

export interface StyleRules {
  /** Every class in a selector */
  readonly classes: ReadonlySet<string>;
  /** The selectors as written, with the properties of the rule itself, in lower case */
  readonly rules: readonly {
    readonly selectors: readonly string[];
    readonly properties: readonly string[];
  }[];
}

export function programStyleRules(
  program: string,
  cssFiles: readonly string[],
  read: ReadText = readFromDisk
): StyleRules {
  const sheets = programStylesheets(path.resolve(program), cssFiles, read).flatMap(file => {
    const css = read(file) ?? '';
    try {
      const rules: StyleRules['rules'][number][] = [];
      postcss.parse(css).walkRules(rule => {
        rules.push({
          selectors: rule.selectors.map(selector => selector.trim().replace(/\s+/g, ' ')),
          properties: rule.nodes.flatMap(node =>
            node.type === 'decl' ? [node.prop.toLowerCase()] : []
          ),
        });
      });
      return [{ rules, classes: [...parseCSS(css, file).classes] }];
    } catch {
      return []; // The compiler reports it
    }
  });
  return {
    classes: new Set(sheets.flatMap(sheet => sheet.classes)),
    rules: sheets.flatMap(sheet => sheet.rules),
  };
}
