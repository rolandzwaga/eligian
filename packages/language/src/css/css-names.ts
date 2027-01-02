/**
 * The names that a stylesheet refers to, and that nothing has to have (spec 072): a custom property
 * in `var(--accent)`, and the `@keyframes` of an animation. Browsers skip what refers to one that is
 * not there. A name that the program, its layout or its code says counts as set.
 */
import type { ReadText } from '../utils/program-files.js';
import { closestNames } from '../utils/similar-names.js';
import type { CssCode } from './css-check-codes.js';
import { unusedNames } from './unused-classes.js';

export interface CssNames {
  /** Nothing sets the custom property; with the ones that look like it */
  unsetVariable(name: string): readonly string[] | undefined;
  /** There are no `@keyframes` with this name */
  noKeyframes(name: string): readonly string[] | undefined;
  /** Nothing reads the custom property, and one that looks like it is read */
  unreadVariable(name: string): readonly string[] | undefined;
}

const READ = /var\(\s*(--[\w-]+)/g;
const KEYFRAMES = /@(?:-\w+-)?keyframes\s+["']?([\w-]+)/g;
const namesIn = (pattern: RegExp, texts: readonly string[]): readonly string[] => [
  ...new Set(texts.flatMap(text => [...text.matchAll(pattern)].map(([, name]) => name))),
];

/** `others`: every program, as of `unusedNames` */
export function cssNames(
  program: string,
  read: ReadText,
  others: readonly string[] = []
): CssNames {
  const seen = new Map<string, string>();
  const reading: ReadText = file => {
    const text = read(file);
    if (text !== undefined) seen.set(file, text);
    return text;
  };
  const isCss = (file: string) => file.endsWith('.css');
  /** Whether no text has the name in the part of it that counts. The files are read when it is first asked. */
  const nowhereIn = (partOf: (text: string, file: string) => string) => {
    const known = new Map<string, boolean>();
    let isNowhere: ((name: string) => boolean) | undefined;
    return (name: string): boolean => {
      const before = known.get(name);
      if (before !== undefined) return before;
      isNowhere ??= unusedNames(program, reading, {
        separators: '-',
        isRead: () => true,
        others,
        partOf,
      });
      const found = isNowhere(name);
      known.set(name, found);
      return found;
    };
  };

  // What is left of a text without the places that only read a property, or only use an animation
  const isUnset = nowhereIn(text => text.replace(READ, 'var('));
  const isUnread = nowhereIn((text, file) =>
    isCss(file) || file.endsWith('.eligian')
      ? (text.match(READ) ?? []).map(each => `${each})`).join('\n')
      : text
  );
  const hasNoKeyframes = nowhereIn((text, file) =>
    isCss(file) ? namesIn(KEYFRAMES, [text]).join('\n') : text
  );
  const texts = () => [...seen.values()];
  const declared = () => namesIn(/(--[\w-]+)["']?\s*:/g, texts());

  return {
    unsetVariable: name => (isUnset(name) ? closestNames(name, declared()) : undefined),
    noKeyframes: name =>
      hasNoKeyframes(name) ? closestNames(name, namesIn(KEYFRAMES, texts())) : undefined,
    unreadVariable: name => {
      if (!isUnread(name)) return undefined;
      const meant = closestNames(name, namesIn(READ, texts()));
      return meant.length > 0 ? meant : undefined;
    },
  };
}

const KEYWORDS: ReadonlySet<string> = new Set([
  ...['none', 'initial', 'inherit', 'unset', 'revert', 'revert-layer', 'auto'],
  ...['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end'],
  ...['infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse'],
  ...['forwards', 'backwards', 'both', 'running', 'paused', 'replace', 'add', 'accumulate'],
  ...['allow-discrete', 'all', 'scroll', 'view'],
]);

/** The words of a value that are a name: no keyword, number, string or function */
export const ownNames = (value: string): readonly string[] =>
  value
    .replace(/!important/gi, '')
    .replace(/[\w-]+\((?:[^()]|\([^()]*\))*\)/g, ' ')
    .split(/[\s,]+/)
    .filter(word => /^-?[a-z_][\w-]*$/i.test(word) && !KEYWORDS.has(word.toLowerCase()));

/** The custom properties that a value reads without another value to fall back on */
const variablesIn = (value: string): readonly string[] =>
  [...value.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)].map(([, name]) => name);

export interface MissingName {
  readonly code: CssCode;
  readonly message: string;
  readonly name: string;
  readonly suggestions: readonly string[];
}

/** What `value` refers to and is not there. `property`: as CSS has it */
export function missingNames(
  property: string,
  value: string,
  names: CssNames
): readonly MissingName[] {
  const variables = variablesIn(value).flatMap((name): MissingName[] => {
    const suggestions = names.unsetVariable(name);
    return suggestions
      ? [
          {
            code: 'css-unknown-variable',
            message: `Nothing sets '${name}', so '${property}' has no value here.`,
            name,
            suggestions,
          },
        ]
      : [];
  });
  if (!/^(?:-\w+-)?animation(?:-name)?$/i.test(property)) return variables;
  const animations = ownNames(value).flatMap((name): MissingName[] => {
    const suggestions = names.noKeyframes(name);
    return suggestions
      ? [
          {
            code: 'css-unknown-animation',
            message: `There are no @keyframes '${name}', so nothing moves.`,
            name,
            suggestions,
          },
        ]
      : [];
  });
  return [...variables, ...animations];
}
