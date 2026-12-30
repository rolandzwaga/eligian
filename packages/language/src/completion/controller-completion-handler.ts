/**
 * Controller / label-ID completion for {@link EligianCompletionProvider}'s
 * `getCompletion` override (Feature 035 US3).
 *
 * Langium's default `completionFor` does not provide completions inside string
 * literals, so controller-name and label-ID completions are resolved here,
 * before falling back to the default provider. Extracted verbatim from the
 * provider (W3 decomposition).
 */

import { AstUtils, CstUtils, GrammarUtils, type LangiumDocument } from 'langium';
import type { CompletionList, CompletionParams } from 'vscode-languageserver';
import { controllerMetadata } from '../compiler/operations/host-operations.js';
import type { EligianServices } from '../eligian-module.js';
import { isRouteDeclaration, isStringLiteral } from '../generated/ast.js';
import { findActiveCall } from '../lsp/eligian-signature-help-provider.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { endsInOpenString } from '../utils/string-utils.js';
import { detectContext } from './context.js';
import { getControllerNameCompletions, getLabelIDCompletions } from './controllers.js';
import { replacingString } from './in-string.js';

/**
 * Resolve controller-name / label-ID string-literal completions.
 *
 * @returns the completion list when the cursor is in a controller-name or
 * label-ID position, or `null` when the caller should fall back to the default
 * Langium completion.
 */
export function resolveStringLiteralCompletion(
  document: LangiumDocument,
  params: CompletionParams,
  services: EligianServices
): CompletionList | null {
  // Detect controller context at cursor position
  const offset = document.textDocument.offsetAt(params.position);
  const position = params.position;
  const cursorContext = detectContext(document, position);

  // If we're in controller name or label ID position, provide custom completions
  if (cursorContext.isInControllerName) {
    // Controller name completion: addController("|") or addController("Nav|")
    // Simply return all controller completions - VS Code will filter by what's typed

    // Determine if we need to include quotes in insertText
    // Check if cursor is right after opening paren (no quotes yet)
    const text = document.textDocument.getText();
    const textBeforeCursor = text.substring(0, offset);
    const includeQuotes = textBeforeCursor.trimEnd().endsWith('(');

    const controllerCompletions = getControllerNameCompletions(
      {
        document,
        textDocument: document.textDocument,
        offset,
        position,
        tokenOffset: offset,
        tokenEndOffset: offset,
        features: [],
      },
      includeQuotes
    );

    return { items: replacingString(document, offset, controllerCompletions), isIncomplete: false };
  }

  if (isAtLabelIdParameter(document, offset)) {
    // Label ID completion at every `ParameterType:labelId` controller parameter (spec 060 FR-030):
    // addController("LabelController", "|"), addController("PinnedLabelController", t, a, "|")
    const documentUri = document.uri.toString();
    const labelRegistry = services.labels.LabelRegistry;
    const labelCompletions = getLabelIDCompletions(documentUri, labelRegistry);

    return { items: replacingString(document, offset, labelCompletions), isIncomplete: false };
  }

  if (isAtRouteTranslationKey(document, offset)) {
    // Locale keys in a route's menu label: route "x" at 5s label key "|" (spec 061 FR-036)
    return {
      items: replacingString(
        document,
        offset,
        getLabelIDCompletions(document.uri.toString(), services.labels.LabelRegistry)
      ),
      isIncomplete: false,
    };
  }

  // Otherwise, fallback to default Langium completion
  return null;
}

/**
 * Whether the cursor is inside a string-literal argument of `addController` whose controller
 * parameter is a `ParameterType:labelId` (spec 060 FR-030).
 *
 * Works from the AST ({@link findActiveCall}) rather than {@link detectContext}'s
 * `controllerName` / `controllerParameterIndex`: those are undefined in an unterminated string at
 * the end of the file, and the parameter index counts quoted strings only, so it is off after an
 * array argument such as `PinnedLabelController`'s anchor.
 */
function isAtLabelIdParameter(document: LangiumDocument, offset: number): boolean {
  const active = findActiveCall(document, offset);
  if (
    !active ||
    active.activeParameter < 1 ||
    getOperationCallName(active.call) !== 'addController'
  ) {
    return false;
  }
  const first = active.call.args[0];
  const name = isStringLiteral(first) ? first.value : undefined;
  const param = name
    ? controllerMetadata(name, active.call)?.parameters[active.activeParameter - 1]
    : undefined;
  if (param?.type !== 'ParameterType:labelId') {
    return false;
  }
  const text = document.textDocument.getText();
  return endsInOpenString(text.slice(active.argumentStart, offset));
}

/** `route "<name>" at <time> label key "<typed so far>` up to the cursor, string not closed. */
const OPEN_ROUTE_TRANSLATION_KEY = /\broute\s+"[^"]*"\s+at\s.*\blabel\s+key\s+"[^"]*$/;

/**
 * Whether the cursor is inside the `label key "…"` string of a route declaration (spec 061
 * FR-036). An unterminated string at the end of a line does not parse into the route, so that
 * case is recognised from the line's text before the cursor.
 */
function isAtRouteTranslationKey(document: LangiumDocument, offset: number): boolean {
  const root = document.parseResult.value.$cstNode;
  const leaf = root ? CstUtils.findLeafNodeAtOffset(root, offset) : undefined;
  const route = leaf ? AstUtils.getContainerOfType(leaf.astNode, isRouteDeclaration) : undefined;
  const keyNode = route?.$cstNode
    ? GrammarUtils.findNodeForProperty(route.$cstNode, 'translationKey')
    : undefined;
  if (keyNode && keyNode.offset < offset && offset < keyNode.end) {
    return true;
  }
  const text = document.textDocument.getText();
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  return OPEN_ROUTE_TRANSLATION_KEY.test(text.slice(lineStart, offset));
}
