/**
 * What is wrong with a class name or a selector of a program, for every place that has one
 * (css-strings.ts): a selector that cannot be read, and the classes and ids that the program's
 * stylesheets and layout do not have, with suggestions.
 */
import type { EligianServices } from '../eligian-module.js';
import type { Program } from '../generated/ast.js';
import { diagnosticCode } from '../validators/codes.js';
import type { CssString } from './css-strings.js';
import { findSimilarClasses } from './levenshtein.js';
import { parseSelector } from './selector-parser.js';
import { namesNotInLayout, selectorNames } from './selector-sources.js';

export interface CssIssue {
  readonly severity: 'error' | 'warning';
  readonly code: string;
  /** What is wrong; a place can follow */
  readonly subject: string;
  /** What the message ends with: nothing, or a full stop and the suggestions */
  readonly end: string;
  /** For an unknown name only */
  readonly suggestions?: readonly string[];
}

/**
 * The class names in the value of a className argument: jQuery, which gets it, takes several with
 * white space between them. An empty value is one name, which no stylesheet has.
 */
export const classNamesIn = (value: string): string[] => value.trim().split(/\s+/);

/** The names of `names` that `known` does not have, each once. */
function unknownNames(
  names: Iterable<string>,
  known: Set<string>,
  what: string,
  code: string
): CssIssue[] {
  return [...new Set(names)]
    .filter(name => !known.has(name))
    .map(name => {
      const suggestions = findSimilarClasses(name, known, 2, 3);
      const end = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '.';
      return { severity: 'error', code, subject: `${what}: '${name}'`, end, suggestions };
    });
}

/** What is wrong with `value` in `program`, whose stylesheets are registered. */
export function cssStringIssues(
  { role, value }: Pick<CssString, 'role' | 'value'>,
  services: EligianServices,
  program: Program,
  documentUri: string
): CssIssue[] {
  if (value === undefined) return [];
  const names = selectorNames(services, program, documentUri);
  if (role === 'className') {
    return unknownNames(
      classNamesIn(value),
      names.cssClasses,
      'Unknown CSS class',
      diagnosticCode('unknown_css_class')
    );
  }
  const { classes, ids, valid, error } = parseSelector(value);
  if (!valid) {
    return [
      {
        severity: 'error',
        code: diagnosticCode('invalid_css_selector'),
        subject: `Invalid CSS selector syntax: ${error}`,
        end: '',
      },
    ];
  }
  return [
    ...unknownNames(
      classes,
      names.classes,
      'Unknown CSS class in selector',
      diagnosticCode('unknown_css_class_in_selector')
    ),
    ...unknownNames(
      ids,
      names.ids,
      'Unknown CSS ID in selector',
      diagnosticCode('unknown_css_id_in_selector')
    ),
    ...namesNotInLayout({ classes, ids }, services, program, documentUri).map(
      ({ name, layout }): CssIssue => ({
        severity: 'warning',
        code: diagnosticCode('selector_not_in_layout'),
        subject: `'${name}' is not in the layout (${layout}): the selector only matches an element that an operation creates at runtime`,
        end: '',
      })
    ),
  ];
}
