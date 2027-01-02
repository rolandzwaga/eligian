/**
 * The CSS check, one of the program checks (../analysis/program-checks.ts, a bundle of its own:
 * css-tree is large). It reports what a browser would skip without a word
 * in the stylesheets of a program, and in the local ones they `@import`.
 *
 * - `css-unknown-property`: a property that does not exist (`colr`, `widht`).
 * - `css-invalid-value`: a value that its property does not take (`width: 10pz`).
 * - `css-unknown-at-rule`: an at-rule that is one or two letters away from an existing one.
 * - `css-unknown-media-feature`: `@media (max-widht: 800px)`.
 *
 * - `css-unknown-variable` and `css-unknown-animation`: `var(--nope)` without a fallback, and an
 *   animation without `@keyframes` (css-names.ts).
 *
 * And what nothing uses, in the stylesheets below the program's directory: `css-unused-class`
 * (unused-classes.ts).
 *
 * PostCSS reads the stylesheet, and css-tree knows what CSS has. It is behind the newest browsers, so what may be right is left
 * alone: everything inside `@supports`, vendor prefixes, values with `var()`, a function it
 * does not know or knows an older form of, and descriptors (`@property`, `@font-face`). Syntax errors are the validation's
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
import { isBelow } from '../utils/path-utils.js';
import { type ReadText, readFromDisk } from '../utils/program-files.js';
import { closestNames, editDistance } from '../utils/similar-names.js';
import type { CssCode } from './css-check-codes.js';
import { type CssNames, cssNames, missingNames, ownNames } from './css-names.js';
import { isInPackage, programStylesheets } from './program-stylesheets.js';
import { unusedNames } from './unused-classes.js';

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

/** Relative colors, typed `attr()` and `calc-size()`: browsers have them, css-tree does not */
const NEWER_SYNTAX =
  /(^|[^\w-])((rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*from\s|(attr|calc-size)\()/i;

/** A syntax that says something to an author: short, and without names only the specification knows */
const readable = (syntax: string): boolean =>
  syntax.length <= 80 &&
  !/<(?!(length|percentage|length-percentage|number|integer|color|angle|time|string|opacity-value|alpha-value)\b)/.test(
    syntax
  );

/** The names that `name` was probably meant to be, the closest first */
const meant = (name: string, names: ReadonlySet<string>): string[] =>
  closestNames(
    name,
    [...names].filter(known => !known.startsWith('-'))
  );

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

/** css-tree throws for some values and media queries, whatever `onParseError` is */
function parsed(text: string, options: NonNullable<Parameters<typeof parse>[1]>) {
  try {
    return parse(text, { ...options, onParseError: () => undefined });
  } catch {
    return undefined;
  }
}

/** What to say about a name or a value that browsers skip */
export interface CssProblem {
  readonly message: string;
  /** The closest first */
  readonly suggestions: readonly string[];
}

/** What is wrong with a value of a property that exists; undefined when it may be right */
export function valueProblem(property: string, text: string): CssProblem | undefined {
  // Vendor prefixes
  if (/(^|[^\w-])-[a-z]+-/i.test(text)) return undefined;
  if (NEWER_SYNTAX.test(text)) return undefined;
  const value = parsed(text, { context: 'value' });
  if (!value) {
    // What is in a function that css-tree does not know can be newer, or a filter of an old IE
    const called = [...text.matchAll(/([\w-]+)\(/g)].map(([, name]) => name.toLowerCase());
    if (/^\s*progid:/i.test(text) || called.some(name => name === 'var' || !functions.has(name))) {
      return undefined;
    }
    return {
      message: `Invalid value '${text.trim()}' for '${property}': browsers ignore it.`,
      suggestions: [],
    };
  }
  const called: string[] = [];
  walk(value, node => {
    if (node.type === 'Function') called.push(node.name.toLowerCase());
  });
  const strange = called.filter(name => !functions.has(name));
  const suggestions = strange.flatMap(name => meant(name, functions)).map(name => `${name}()`);
  if (called.includes('var') || (strange.length > 0 && suggestions.length === 0)) return undefined;
  const { error } = lexer.matchProperty(property, value);
  if (!error) return undefined;
  const { syntax } = error as { syntax?: string };
  const expected = syntax !== undefined && readable(syntax) ? ` It takes: ${syntax}.` : '';
  return {
    message: `Invalid value '${generate(value)}' for '${property}': browsers ignore it.${expected}`,
    suggestions,
  };
}

/** The properties that `name` may have been meant to be; undefined when it is one */
export const unknownProperty = (name: string): readonly string[] | undefined =>
  properties.has(name) ? undefined : meant(name, properties);

/** Of several names that are just as close, the reader has to choose */
export const isCertain = (name: string, [first, second]: readonly string[]): boolean =>
  first !== undefined &&
  (second === undefined || editDistance(name, first) < editDistance(name, second));

/**
 * What browsers would skip in one stylesheet, and the classes that are `unused` (asked by name;
 * without it they are not checked).
 */
export function checkCss(
  css: string,
  file: string,
  unused?: (name: string) => boolean,
  names?: CssNames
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
    const [first] = suggestions;
    const certain = name !== undefined && isCertain(name, suggestions);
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
    const problem = valueProblem(property, text);
    if (!problem) return;
    report('css-invalid-value', problem.message, [start, text.length], problem.suggestions);
  };

  const checkTransition = ({ prop, raws, value }: Declaration, start: number) => {
    const text = raws.value?.raw ?? value;
    const offset = start + prop.length + (raws.between ?? ':').length;
    for (const name of ownNames(text)) {
      const suggestions = name.startsWith('-') ? undefined : unknownProperty(name);
      if (!suggestions) continue;
      report(
        'css-unknown-property',
        `Unknown CSS property '${name}': there is nothing to go over into another value.`,
        [offset + text.indexOf(name), name.length],
        suggestions,
        name
      );
    }
  };

  const checkNames = ({ prop, raws, value }: Declaration, start: number) => {
    if (!names) return;
    const text = raws.value?.raw ?? value;
    const offset = start + prop.length + (raws.between ?? ':').length;
    for (const { code, message, name, suggestions } of missingNames(prop, text, names)) {
      report(code, message, [offset + text.indexOf(name), name.length], suggestions, name);
    }
  };

  const checkDeclaration = (declaration: Declaration, start: number) => {
    const { prop, raws, value } = declaration;
    checkNames(declaration, start);
    if (/^(?:-\w+-)?transition(?:-property)?$/i.test(prop)) checkTransition(declaration, start);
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
    const query = parsed(text, { context: 'atrulePrelude', atrule: 'media', positions: true });
    if (!query) {
      // Certainly wrong is only a query that stops in the middle
      if (/(^|[\s)])(and|or|not|only)\s*(,|$)/i.test(text)) {
        report(
          'css-unknown-media-feature',
          `The media query '${text.trim()}' is not complete: browsers never apply it.`,
          [offset, text.length]
        );
      }
      return;
    }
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
  /** Every program of the run or the workspace: one in another folder can use a class too */
  readonly programs?: readonly string[];
  /** What is done already, so a stylesheet that several programs share is reported once */
  readonly checked?: Set<string>;
  /** What the custom properties and animations in them refer to (default: read for this program) */
  readonly names?: CssNames;
}

/**
 * The CSS findings of a program: every local stylesheet it uses and what those `@import`, except
 * the stylesheets of a package, which are not the author's. A stylesheet outside the program's
 * directory is shared with others, so its classes are not checked for use.
 */
export function checkProgramCss(
  program: string,
  cssFiles: readonly string[],
  {
    read = readFromDisk,
    programs,
    checked = new Set(),
    names = cssNames(program, read, programs),
  }: ProgramCssOptions = {}
): CheckDiagnostic[] {
  const directory = path.dirname(program);
  const unused = unusedNames(program, read, { others: programs });
  return programStylesheets(program, cssFiles, read).flatMap(file => {
    if (isInPackage(file)) return [];
    const own = isBelow(directory, file);
    const done = checked.has(file);
    const classesDone = !own || checked.has(`classes ${file}`);
    if (done && classesDone) return [];
    checked.add(file);
    if (own) checked.add(`classes ${file}`);
    const found = checkCss(read(file) ?? '', file, classesDone ? undefined : unused, names);
    return done ? found.filter(({ code }) => code === 'css-unused-class') : found;
  });
}
