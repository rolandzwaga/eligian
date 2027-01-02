/**
 * CSS Context Detection for Code Completion
 *
 * This module detects when the cursor is in a position where CSS class or ID
 * completions should be shown (className parameters or selector strings).
 */

import { AstUtils, CstUtils } from 'langium';
import type { CompletionContext } from 'langium/lsp';
import { isOperationCall, type OperationCall } from '../generated/ast.js';
import { calledAction } from '../typing/parameter-uses.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { isOffsetInStringLiteral } from '../utils/string-utils.js';
import { argumentRole, cssStringAt } from './css-strings.js';

/**
 * Types of completion contexts for CSS
 */
export enum CompletionContextType {
  /** No CSS completion context */
  None = 'None',
  /** Cursor inside className parameter (addClass, removeClass, toggleClass) */
  ClassName = 'ClassName',
  /** Cursor after '.' in selector string */
  SelectorClass = 'SelectorClass',
  /** Cursor after '#' in selector string */
  SelectorID = 'SelectorID',
}

/**
 * Detect if cursor is in a CSS completion context
 *
 * Returns:
 * - ClassName: If inside className parameter (e.g., addClass("|"))
 * - SelectorClass: If after '.' in selector (e.g., selectElement(".|"))
 * - SelectorID: If after '#' in selector (e.g., selectElement("#|"))
 * - None: Otherwise
 *
 * @param context - Langium completion context
 * @returns Type of CSS completion context
 */
export function detectCompletionContext(context: CompletionContext): CompletionContextType {
  const { document, offset } = context;

  const string = cssStringAt(document, offset);
  if (string?.role === 'className') return CompletionContextType.ClassName;
  if (string) {
    const prefixChar = getSelectorPrefixChar(context, offset);
    if (prefixChar === '.') return CompletionContextType.SelectorClass;
    if (prefixChar === '#') return CompletionContextType.SelectorID;
    return CompletionContextType.None;
  }

  // Between the parens of an operation, without a string yet: addClass(|)
  const root = document.parseResult.value.$cstNode;
  const leaf = root && CstUtils.findLeafNodeAtOffset(root, offset);
  const call = AstUtils.getContainerOfType(leaf?.astNode, isOperationCall);
  if (!call || calledAction(call) || getOperationCallName(call) === 'addController') {
    return CompletionContextType.None;
  }
  const before = document.textDocument.getText().substring(0, offset);
  return before.lastIndexOf('(') > before.lastIndexOf(')') &&
    argumentRole(call, argumentIndexAt(call, offset)) === 'className'
    ? CompletionContextType.ClassName
    : CompletionContextType.None;
}

/** The index of the call argument the cursor at `offset` is in (or would start). */
function argumentIndexAt(call: OperationCall, offset: number): number {
  const inside = call.args.findIndex(
    arg => arg.$cstNode !== undefined && arg.$cstNode.offset <= offset && offset <= arg.$cstNode.end
  );
  if (inside >= 0) return inside;
  return call.args.filter(arg => arg.$cstNode !== undefined && arg.$cstNode.end < offset).length;
}

/**
 * Check if cursor is inside a string literal
 *
 * @param context - Langium completion context
 * @param offset - Cursor offset
 * @returns True if cursor is between quotes
 */
function isCursorInStringLiteral(context: CompletionContext, offset: number): boolean {
  const text = context.document.textDocument.getText();
  return isOffsetInStringLiteral(text, offset);
}

/**
 * Get the selector prefix character before cursor (. or #)
 *
 * Returns:
 * - '.' if cursor is after dot (e.g., ".|" or ".button.|")
 * - '#' if cursor is after hash (e.g., "#|" or "#header.|")
 * - null if no prefix or not in string
 *
 * @param context - Langium completion context
 * @param offset - Cursor offset
 * @returns Prefix character or null
 */
function getSelectorPrefixChar(context: CompletionContext, offset: number): '.' | '#' | null {
  if (!isCursorInStringLiteral(context, offset)) {
    return null;
  }

  const text = context.document.textDocument.getText();

  // Strategy: Look backwards from cursor to find the nearest '.' or '#'
  // Cases to handle:
  // 1. ".|" - cursor right after dot → return '.'
  // 2. ".button|" - cursor after class name → return '.'
  // 3. ".button.|" - cursor after second dot → return '.'
  // 4. "div.button|" - cursor after tag+class → return '.' (we DO complete here)
  // 5. "#id|" - cursor after hash → return '#'

  // Look backwards for the nearest '.' or '#'
  for (let i = offset - 1; i >= 0; i--) {
    const char = text[i];

    // Found a prefix character
    if (char === '.' || char === '#') {
      return char as '.' | '#';
    }

    // If we hit a quote, we've gone outside the current string
    if (char === '"' || char === "'") {
      return null;
    }

    // If we hit whitespace or selector combinators, stop searching
    // This means the current word/token doesn't start with . or #
    if (char === ' ' || char === '>' || char === '+' || char === ',') {
      return null;
    }

    // If we hit alphanumeric or hyphen, keep looking backwards
    // This handles ".button|" and ".button.|" cases
    // (continue is implicit at end of loop)
  }

  return null;
}
