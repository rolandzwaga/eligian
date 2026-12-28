/**
 * The CSS check of `eligian check` and `eligian_check`: what a browser would skip without a word
 * in the stylesheets of a program, and in the local ones they `@import`.
 *
 * - `css-unknown-property`: a property that does not exist (`colr`, `widht`).
 * - `css-invalid-value`: a value that its property does not take (`width: 10pz`).
 * - `css-unknown-at-rule`: an at-rule that is one or two letters away from an existing one.
 * - `css-unknown-media-feature`: `@media (max-widht: 800px)`.
 *
 * PostCSS reads the stylesheet, and css-tree knows what CSS has. It is behind the newest browsers, so what may be right is left
 * alone: everything inside `@supports`, vendor prefixes, values with `var()` or a function it does
 * not know, and descriptors (`@property`, `@font-face`). Syntax errors are the validation's
 * (`invalid_css_file`).
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { type CheckDiagnostic, findSimilarClasses, levenshteinDistance } from '@eligian/language';
import type { AtRule, ChildNode, Declaration, Root } from 'postcss';
import { inlineCssImports } from '../bundler/css-imports.js';

export const CSS_CODES = [
  'css-unknown-property',
  'css-invalid-value',
  'css-unknown-at-rule',
  'css-unknown-media-feature',
] as const;
export type CssCode = (typeof CSS_CODES)[number];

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

/** What browsers would skip in one stylesheet. */
export async function checkCss(css: string, file: string): Promise<CheckDiagnostic[]> {
  // css-tree's bundled build: the other one reads its data from files, which the CLI's bundle has not
  const [{ generate, lexer, parse, walk }, { default: postcss }] = await Promise.all([
    // @ts-expect-error the same module as `css-tree`, without types of its own
    import('css-tree/dist/csstree.esm') as Promise<CssTree>,
    import('postcss'),
  ]);
  const properties = new Set(Object.keys(lexer.properties));
  const atRules = new Set(Object.keys(lexer.atrules));
  const functions = new Set(
    Object.keys(lexer.types)
      .filter(type => type.endsWith('()'))
      .map(type => type.slice(0, -2))
  );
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

  /** `styled`: inside a rule; without one, a declaration is a descriptor */
  const visit = (nodes: readonly ChildNode[], styled: boolean) => {
    for (const node of nodes) {
      const start = node.source?.start?.offset ?? 0;
      if (isSupports(node)) continue;
      if (node.type === 'decl' && styled) checkDeclaration(node, start);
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

/**
 * The CSS findings of a compiled program: every local stylesheet it uses, except those of a
 * package, which are not the author's. `checked` holds the files that are done, so a stylesheet
 * that several programs share is reported once.
 */
export async function checkProgramCss(
  program: string,
  cssFiles: readonly string[] | undefined,
  checked: Set<string>
): Promise<CheckDiagnostic[]> {
  const found: CheckDiagnostic[] = [];
  for (const cssFile of cssFiles ?? []) {
    let files: readonly string[];
    try {
      ({ files } = await inlineCssImports(path.resolve(path.dirname(program), cssFile)));
    } catch {
      // A file that is not there is reported where it is imported
      continue;
    }
    for (const file of files) {
      if (checked.has(file) || file.split(path.sep).includes('node_modules')) continue;
      checked.add(file);
      found.push(...(await checkCss(await fs.readFile(file, 'utf-8'), file)));
    }
  }
  return found;
}
