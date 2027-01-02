/**
 * CSS completion branch for {@link EligianCompletionProvider}.
 *
 * Provides className completions and selector (class/id) completions when the
 * cursor is in a CSS context. Extracted verbatim from the provider's
 * `completionFor` (W3 decomposition).
 */

import type { CompletionAcceptor, CompletionContext } from 'langium/lsp';
import {
  CompletionContextType,
  detectCompletionContext as detectCSSCompletionContext,
} from '../css/context-detection.js';
import type { CSSCompletionProvider } from '../css/css-completion.js';
import { pageElementsOf, selectorNames } from '../css/selector-sources.js';
import type { EligianServices } from '../eligian-module.js';
import { isProgram, type Program } from '../generated/ast.js';
import { matches } from '../html/markup.js';
import type { PageElements } from '../html/page-elements.js';
import { neededAt } from '../typing/element-kinds.js';
import { isOffsetInStringLiteral } from '../utils/string-utils.js';
import type { CompletionBranchResult } from './handler-result.js';

/**
 * The classes and ids of the elements that fit what is done with the selector at `offset`, such as a
 * form for `getFormData` (spec 071); undefined when nothing asks for a kind of element.
 */
function fittingNames(program: Program, { layout }: PageElements, offset: number) {
  const needed = neededAt(program, offset);
  if (needed.length === 0) return undefined;
  const elements = layout.elements.filter(element =>
    needed.every(selector => matches(layout, element, selector) !== false)
  );
  return {
    ids: new Set(elements.flatMap(({ attribs }) => attribs.id ?? [])),
    classes: new Set(elements.flatMap(({ attribs }) => attribs.class?.split(/\s+/) ?? [])),
  };
}

/**
 * Handle CSS className / selector completion contexts.
 *
 * @returns `fallthrough` when not in a CSS context, `done` for className
 * completions (no super call), or `finalize-noop` for selector completions
 * (caller finalizes via `super.completionFor` with a no-op acceptor).
 */
export function handleCssCompletion(
  context: CompletionContext,
  acceptor: CompletionAcceptor,
  services: EligianServices,
  cssCompletionProvider: CSSCompletionProvider
): CompletionBranchResult {
  // Check if we're in a CSS completion context (className parameters or selectors)
  const cssContext = detectCSSCompletionContext(context);
  if (cssContext === CompletionContextType.None) {
    return { status: 'fallthrough' };
  }

  const cssRegistry = services.css.CSSRegistry;
  const documentUri = context.document.uri.toString();

  const classes = cssRegistry.getClassesForDocument(documentUri);
  // Idea #18: selectors also complete the classes and ids of the layout HTML
  const root = context.document.parseResult.value;
  const selector = isProgram(root)
    ? selectorNames(services, root, documentUri)
    : { classes, ids: cssRegistry.getIDsForDocument(documentUri) };
  const ids = selector.ids;
  const page = isProgram(root) ? pageElementsOf(services, root, documentUri) : undefined;
  const fits = isProgram(root) && page ? fittingNames(root, page, context.offset) : undefined;

  if (cssContext === CompletionContextType.ClassName) {
    // Check if cursor is inside quotes or between parens
    const text = context.document.textDocument.getText();
    const offset = context.offset;
    const needsQuotes = !isOffsetInStringLiteral(text, offset);

    // ALWAYS add CSS completions when in className context, regardless of next.type
    // This ensures they're added for ALL Langium completion queries
    cssCompletionProvider.provideCSSClassCompletions(context, classes, acceptor, needsQuotes);

    // ALWAYS return early for className context - don't let super process anything
    // Calling super seems to clear/filter our completions
    return { status: 'done' };
  } else if (cssContext === CompletionContextType.SelectorClass) {
    cssCompletionProvider.provideSelectorCompletions(
      context,
      selector.classes,
      ids,
      'class',
      acceptor,
      fits?.classes
    );
    // Caller finalizes via super.completionFor with a no-op acceptor.
    return { status: 'finalize-noop' };
  } else if (cssContext === CompletionContextType.SelectorID) {
    cssCompletionProvider.provideSelectorCompletions(
      context,
      selector.classes,
      ids,
      'id',
      acceptor,
      fits?.ids
    );
    // Caller finalizes via super.completionFor with a no-op acceptor.
    return { status: 'finalize-noop' };
  }

  return { status: 'fallthrough' };
}
