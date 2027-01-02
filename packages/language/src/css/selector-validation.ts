/**
 * What is wrong with a class name or a selector of a program, for every place that has one
 * (css-strings.ts): a selector that cannot be read, and the classes and ids that the program's
 * stylesheets and layout do not have, with suggestions.
 */
import type { EligianServices } from '../eligian-module.js';
import type { Program } from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { diagnosticCode } from '../validators/codes.js';
import type { CssString } from './css-strings.js';
import { parseSelector } from './selector-parser.js';
import {
  layoutFileName,
  namesNotInLayout,
  pageElementsOf,
  selectorNames,
} from './selector-sources.js';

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
      const suggestions = findSimilar(name, known);
      const end = suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '.';
      return { severity: 'error', code, subject: `${what}: '${name}'`, end, suggestions };
    });
}

/** What is wrong with `value` in `program`, whose stylesheets are registered. */
export function cssStringIssues(
  { role, value, inPage }: Pick<CssString, 'role' | 'value' | 'inPage'>,
  services: EligianServices,
  program: Program,
  documentUri: string
): readonly CssIssue[] {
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
  const page = pageElementsOf(services, program, documentUri);
  const severity = page?.isFixed && !inPage ? 'error' : 'warning';
  const code = diagnosticCode('selector_not_in_layout');
  const issues = [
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
        severity,
        code,
        subject: `'${name}' is not in the layout (${layout}), and nothing creates it: the selector matches no element`,
        end: '',
      })
    ),
  ];
  const isNowhere = issues.length === 0 && !inPage && page?.matchesNothing(value);
  const all: readonly CssIssue[] = isNowhere
    ? [
        {
          severity,
          code,
          subject: `Nothing in the layout (${layoutFileName(program)}) matches '${value}'`,
          end: '',
        },
      ]
    : issues;
  return all.filter(each => each.severity === 'error' || services.validation.Settings.types);
}

/**
 * What is wrong with the start of a text whose rest is only known while it plays: `#card-` when no
 * element has an id that starts with `card-`.
 */
export function cssStartIssues(
  { role, value }: { readonly role: CssString['role']; readonly value: string },
  services: EligianServices,
  program: Program,
  documentUri: string
): readonly CssIssue[] {
  const [, mark, start] =
    (role === 'className' ? /()([\w-]+)$/ : /([#.])([\w-]+)$/).exec(value) ?? [];
  if (!start || !services.validation.Settings.types) return [];
  const { classes, ids, cssClasses } = selectorNames(services, program, documentUri);
  const known = role === 'className' ? cssClasses : mark === '#' ? ids : classes;
  if ([...known].some(name => name.startsWith(start))) return [];
  const isMade =
    role === 'selector' && pageElementsOf(services, program, documentUri)?.mentions(start);
  if (isMade) return [];
  const [what, code] =
    role === 'className'
      ? ['CSS class', diagnosticCode('unknown_css_class')]
      : mark === '#'
        ? ['CSS ID in selector', diagnosticCode('unknown_css_id_in_selector')]
        : ['CSS class in selector', diagnosticCode('unknown_css_class_in_selector')];
  return [
    {
      severity: 'warning',
      code,
      subject: `Unknown ${what}: nothing starts with '${start}'`,
      end: '.',
    },
  ];
}
