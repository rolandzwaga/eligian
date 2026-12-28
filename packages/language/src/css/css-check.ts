/**
 * The CSS check of `eligian check`, `eligian_check` and the language server. Imported as
 * `@eligian/language/css-check` (a bundle of its own), because css-tree is large. It reports what a browser would skip without a word
 * in the stylesheets of a program, and in the local ones they `@import`.
 *
 * - `css-unknown-property`: a property that does not exist (`colr`, `widht`).
 * - `css-invalid-value`: a value that its property does not take (`width: 10pz`).
 * - `css-unknown-at-rule`: an at-rule that is one or two letters away from an existing one.
 * - `css-unknown-media-feature`: `@media (max-widht: 800px)`.
 *
 * And what nothing uses, in the stylesheets below the program's directory: `css-unused-class`
 * (unused-classes.ts).
 *
 * PostCSS reads the stylesheet, and css-tree knows what CSS has. It is behind the newest browsers, so what may be right is left
 * alone: everything inside `@supports`, vendor prefixes, values with `var()` or a function it does
 * not know, and descriptors (`@property`, `@font-face`). Syntax errors are the validation's
 * (`invalid_css_file`).
 */
import * as path from 'node:path';
// The bundled build of css-tree: the other one reads its data from files, which a bundle has not
// @ts-expect-error the same module as `css-tree`, without types of its own
import * as bundledCssTree from 'css-tree/dist/csstree.esm';
import postcss, {
  type AtRule,
  type ChildNode,
  type Declaration,
  type Root,
  type Rule,
} from 'postcss';
import selectorParser from 'postcss-selector-parser';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import type { CssCode } from './css-check-codes.js';
import { parseCSS } from './css-parser.js';
import { findSimilarClasses, levenshteinDistance } from './levenshtein.js';
import { type ReadText, readFromDisk, unusedNames } from './unused-classes.js';

/** Media features with a `min-` and a `max-` form */
const RANGES = [
  ...['width', 'height', 'aspect-ratio', 'resolution', 'color', 'color-index', 'monochrome'],
  ...['device-width', 'device-height', 'device-aspect-ratio'],
  ...['horizontal-viewport-segments', 'vertical-viewport-segments'],
];
const MEDIA_FEATURES: ReadonlySet<string> = new Set([
  ...RANGES.flatMap(name => [name, `min-${name}`, `max-${name}`]),
  ...['orientation', 'scan', 'grid', 'update', 'overflow-block', 'overflow-inline'],
  ...['color-gamut', 'dynamic-range', 'video-color-gamut', 'video-dynamic-range'],
  ...['display-mode', 'display-state', 'device-posture', 'resizable', 'inverted-colors'],
  ...['pointer', 'hover', 'any-pointer', 'any-hover', 'nav-controls', 'environment-blending'],
  ...['prefers-reduced-motion', 'prefers-reduced-transparency', 'prefers-reduced-data'],
  ...['prefers-contrast', 'prefers-color-scheme', 'forced-colors', 'scripting', 'shape'],
]);

/** A syntax that says something to an author: short, and without names only the specification knows */
const readable = (syntax: string): boolean =>
  syntax.length <= 80 &&
  !/<(?!(length|percentage|length-percentage|number|integer|color|angle|time|string|opacity-value|alpha-value)\b)/.test(
    syntax
  );

const letters = (name: string): string => [...name].sort().join('');

/** The names that `name` was probably meant to be, the closest first */
function meant(name: string, names: ReadonlySet<string>): string[] {
  const plain = [...names].filter(known => !known.startsWith('-'));
  // Two letters in the wrong order: that is the one
  const swapped = plain.filter(known => letters(known) === letters(name));
  return swapped.length > 0 ? swapped : findSimilarClasses(name, new Set(plain));
}

const isSupports = (node: ChildNode): boolean =>
  node.type === 'atrule' && node.name.toLowerCase() === 'supports';

/** css-tree, with the names its lexer knows, which @types/css-tree leaves out (functions as `rgb()`) */
type CssTree = typeof import('css-tree') & {
  readonly lexer: Readonly<Record<'properties' | 'atrules' | 'types', object>>;
};

const { generate, lexer, parse, walk } = bundledCssTree as CssTree;
const properties = new Set(Object.keys(lexer.properties));
const atRules = new Set(Object.keys(lexer.atrules));
const functions = new Set(
  Object.keys(lexer.types)
    .filter(type => type.endsWith('()'))
    .map(type => type.slice(0, -2))
);

/**
 * What browsers would skip in one stylesheet, and the classes that are `unused` (asked by name;
 * without it they are not checked).
 */
export function checkCss(
  css: string,
  file: string,
  unused?: (name: string) => boolean
): CheckDiagnostic[] {
  const found: CheckDiagnostic[] = [];

  let root: Root;
  try {
    root = postcss.parse(css);
  } catch {
    // The validation reports it (`invalid_css_file`), for imported stylesheets as well
    return [];
  }

  /** `start`: where it is in the stylesheet; `name`: the mistyped name, for a quick fix */
  const report = (
    code: CssCode,
    message: string,
    [start, length]: readonly [start: number, length: number],
    suggestions: readonly string[] = [],
    name?: string
  ) => {
    const [from, to] = [start, start + length].map(at => root.source?.input.fromOffset(at));
    const range = {
      line: from?.line ?? 1,
      column: from?.col ?? 1,
      endLine: to?.line ?? 1,
      endColumn: to?.col ?? 1,
    };
    const [first, second] = suggestions;
    // Two names just as close: the reader has to choose
    const certain =
      name !== undefined &&
      first !== undefined &&
      (second === undefined ||
        levenshteinDistance(name, first) < levenshteinDistance(name, second));
    found.push({
      file,
      severity: 'warning',
      message:
        first === undefined ? message : `${message} Did you mean: ${suggestions.join(', ')}?`,
      ...range,
      code,
      ...(first === undefined
        ? {}
        : {
            data: { suggestions, ...(certain ? { quickFix: { ...range, newText: first } } : {}) },
          }),
    });
  };

  const checkValue = (property: string, text: string, start: number) => {
    // Vendor prefixes
    if (/(^|[^\w-])-[a-z]+-/i.test(text)) return;
    const value = parse(text, { context: 'value', onParseError: () => undefined });
    const called: string[] = [];
    walk(value, node => {
      if (node.type === 'Function') called.push(node.name.toLowerCase());
    });
    const strange = called.filter(name => !functions.has(name));
    const suggestions = strange.flatMap(name => meant(name, functions)).map(name => `${name}()`);
    if (called.includes('var') || (strange.length > 0 && suggestions.length === 0)) return;
    const { error } = lexer.matchProperty(property, value);
    if (!error) return;
    const { syntax } = error as { syntax?: string };
    const expected = syntax !== undefined && readable(syntax) ? ` It takes: ${syntax}.` : '';
    report(
      'css-invalid-value',
      `Invalid value '${generate(value)}' for '${property}': browsers ignore it.${expected}`,
      [start, text.length],
      suggestions
    );
  };

  const checkDeclaration = (declaration: Declaration, start: number) => {
    const { prop, raws, value } = declaration;
    // Custom properties, vendor prefixes, and the hacks for old browsers (`*zoom`)
    if (!/^[a-z]/i.test(prop) || /^[*_]/.test(raws.before?.trim() ?? '')) return;
    const property = prop.toLowerCase();
    if (properties.has(property)) {
      checkValue(
        property,
        raws.value?.raw ?? value,
        start + prop.length + (raws.between ?? ':').length
      );
      return;
    }
    report(
      'css-unknown-property',
      `Unknown CSS property '${prop}': browsers ignore it.`,
      [start, prop.length],
      meant(property, properties),
      property
    );
  };

  const checkMedia = ({ params, raws }: AtRule, start: number) => {
    const text = raws.params?.raw ?? params;
    const offset = start + '@media'.length + (raws.afterName ?? ' ').length;
    const query = parse(text, {
      context: 'atrulePrelude',
      atrule: 'media',
      positions: true,
      onParseError: () => undefined,
    });
    const checkFeature = (name: string, at: number) => {
      const feature = name.toLowerCase();
      if (feature.includes('--') || feature.startsWith('-') || MEDIA_FEATURES.has(feature)) return;
      report(
        'css-unknown-media-feature',
        `Unknown media feature '${name}': browsers never apply this query.`,
        [offset + at, name.length],
        meant(feature, MEDIA_FEATURES),
        feature
      );
    };
    walk(query, node => {
      if (node.type === 'Feature') {
        // Its place is that of the parenthesis
        const at = node.loc?.start.offset ?? 0;
        checkFeature(node.name, text.indexOf(node.name, at));
      } else if (node.type === 'FeatureRange') {
        for (const part of [node.left, node.middle, node.right]) {
          if (part?.type === 'Identifier') checkFeature(part.name, part.loc?.start.offset ?? 0);
        }
      }
    });
  };

  const reported = new Set<string>();
  const checkClasses = ({ raws, selector }: Rule, start: number) => {
    const text = raws.selector?.raw ?? selector;
    const visitClasses = selectorParser(selectors => {
      selectors.walkClasses(({ value, sourceIndex }) => {
        if (reported.has(value) || !unused?.(value)) return;
        reported.add(value);
        report(
          'css-unused-class',
          `Nothing uses the class '${value}': it is not in the program, its layout or its host code.`,
          [start + sourceIndex, value.length + 1]
        );
      });
    });
    try {
      visitClasses.processSync(text);
    } catch {
      // Not a selector: the validation reports it
    }
  };

  /** `styled`: inside a rule; without one, a declaration is a descriptor */
  const visit = (nodes: readonly ChildNode[], styled: boolean) => {
    for (const node of nodes) {
      const start = node.source?.start?.offset ?? 0;
      if (isSupports(node)) continue;
      if (node.type === 'decl' && styled) checkDeclaration(node, start);
      if (node.type === 'rule' && unused) checkClasses(node, start);
      if (node.type === 'atrule') {
        const name = node.name.toLowerCase();
        if (name === 'media') checkMedia(node, start);
        const suggestions = atRules.has(name) || name.startsWith('-') ? [] : meant(name, atRules);
        if (suggestions.length > 0) {
          report(
            'css-unknown-at-rule',
            `Unknown at-rule '@${node.name}': browsers skip it and everything in it.`,
            [start, node.name.length + 1],
            suggestions.map(known => `@${known}`),
            `@${name}`
          );
        }
      }
      if ('nodes' in node && node.nodes) visit(node.nodes, styled || node.type === 'rule');
    }
  };
  visit(root.nodes, false);
  return found;
}

export interface ProgramCssOptions {
  /** Reads the stylesheets and the texts that may use their classes (default: from disk) */
  readonly read?: ReadText;
  /** What is done already, so a stylesheet that several programs share is reported once */
  readonly checked?: Set<string>;
}

const isBelow = (directory: string, file: string): boolean => {
  const relative = path.relative(directory, file);
  return !relative.startsWith('..') && !path.isAbsolute(relative);
};

/**
 * The CSS findings of a program: every local stylesheet it uses and what those `@import`, except
 * the stylesheets of a package, which are not the author's. A stylesheet outside the program's
 * directory is shared with others, so its classes are not checked for use.
 */
export function checkProgramCss(
  program: string,
  cssFiles: readonly string[],
  { read = readFromDisk, checked = new Set() }: ProgramCssOptions = {}
): CheckDiagnostic[] {
  const directory = path.dirname(program);
  const unused = unusedNames(program, read);
  const readOrFail = (file: string): string => {
    const text = read(file);
    if (text === undefined) throw new Error(`Cannot read ${file}`);
    return text;
  };
  const files = new Set(
    cssFiles.flatMap(cssFile => {
      const file = path.resolve(directory, cssFile);
      const css = read(file);
      // A file that is not there is reported where it is imported
      if (css === undefined) return [];
      return [...(parseCSS(css, file, { readFile: readOrFail }).importedFiles ?? []), file];
    })
  );
  return [...files].flatMap(file => {
    if (file.split(path.sep).includes('node_modules')) return [];
    const own = isBelow(directory, file);
    const done = checked.has(file);
    const classesDone = !own || checked.has(`classes ${file}`);
    if (done && classesDone) return [];
    checked.add(file);
    if (own) checked.add(`classes ${file}`);
    const found = checkCss(read(file) ?? '', file, classesDone ? undefined : unused);
    return done ? found.filter(({ code }) => code === 'css-unused-class') : found;
  });
}
