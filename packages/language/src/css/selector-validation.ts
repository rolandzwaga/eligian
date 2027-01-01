/**
 * Shared selector-against-CSS validation.
 *
 * Single source of truth for "parse a selector string, then report unknown
 * classes/IDs (with did-you-mean suggestions) against the imported CSS". Used by
 * both the operation-call selector check and the `navigate` selector check.
 */
import type { AstNode, ValidationAcceptor } from 'langium';
import { diagnosticCode } from '../validators/codes.js';
import { findSimilarClasses } from './levenshtein.js';
import { parseSelector } from './selector-parser.js';

/**
 * The class names in the value of a className argument: jQuery, which gets it, takes several with
 * white space between them. An empty value is one name, which no stylesheet has.
 */
export const classNamesIn = (value: string): string[] => value.trim().split(/\s+/);

/** Reports each class in a className argument that the imported CSS does not have. */
export function reportClassIssues(
  value: string,
  node: AstNode,
  availableClasses: Set<string>,
  accept: ValidationAcceptor
): void {
  for (const className of new Set(classNamesIn(value))) {
    if (availableClasses.has(className)) continue;
    const suggestions = findSimilarClasses(className, availableClasses, 2, 3);
    const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
    accept('error', `Unknown CSS class: '${className}'.${hint}`, {
      node,
      data: { code: diagnosticCode('unknown_css_class'), suggestions },
    });
  }
}

/**
 * Validate a selector string against the available CSS classes and IDs,
 * emitting errors on `node` for invalid syntax or unknown classes/IDs.
 */
export function reportSelectorIssues(
  selectorString: string,
  node: AstNode,
  availableClasses: Set<string>,
  availableIDs: Set<string>,
  accept: ValidationAcceptor,
  /** The node property holding the selector, to highlight just it (idea #17) */
  property?: string
): void {
  const { classes, ids, valid, error } = parseSelector(selectorString);

  if (!valid) {
    accept('error', `Invalid CSS selector syntax: ${error}`, {
      node,
      ...(property ? { property } : {}),
      data: { code: diagnosticCode('invalid_css_selector') },
    });
    return;
  }

  for (const className of classes) {
    if (!availableClasses.has(className)) {
      const suggestions = findSimilarClasses(className, availableClasses, 2, 3);
      let message = `Unknown CSS class in selector: '${className}'.`;
      if (suggestions.length > 0) {
        message += ` Did you mean: ${suggestions.join(', ')}?`;
      }
      accept('error', message, {
        node,
        ...(property ? { property } : {}),
        data: { code: diagnosticCode('unknown_css_class_in_selector'), suggestions },
      });
    }
  }

  for (const idName of ids) {
    if (!availableIDs.has(idName)) {
      // Idea #18: ids get suggestions too (from the CSS and the layout HTML)
      const suggestions = findSimilarClasses(idName, availableIDs, 2, 3);
      const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
      accept('error', `Unknown CSS ID in selector: '${idName}'.${hint}`, {
        node,
        ...(property ? { property } : {}),
        data: { code: diagnosticCode('unknown_css_id_in_selector'), suggestions },
      });
    }
  }
}
