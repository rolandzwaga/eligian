/**
 * Quick fix 'Insert selectElement(…)' (audit feature idea #17) for an
 * operation (or action call) that needs `selectedElement` while nothing is
 * selected yet: inserts a selectElement call right before it. For an action
 * called directly as an `at` event (`at 0s..1s show("#a")`) it offers
 * 'Add target "…"' instead, with the argument the action selects.
 *
 * The selector is guessed: the selection in force at the call (`selection.ts`), a selector-like parameter of the enclosing action (`sel`,
 * `selector`, `target`, `element`), else an empty string to fill in.
 */
import { AstUtils, CstUtils, type LangiumDocument } from 'langium';
import {
  type CodeAction,
  CodeActionKind,
  type Diagnostic,
  type Range,
} from 'vscode-languageserver-protocol';
import {
  type ActionDefinition,
  type Expression,
  isActionDefinition,
  isOperationCall,
  isParameterReference,
  isProgram,
  isStringLiteral,
  isTimedEvent,
  isVariableReference,
  type OperationCall,
} from '../generated/ast.js';
import { messageText } from '../utils/diagnostic-message.js';
import { selectionAt } from './selection.js';

const DEPENDENCY_CODES = new Set(['missing-dependency', 'missing-action-dependency']);
const SELECTOR_PARAMETER = /^(sel|selector|target|element|el)$/i;

/** The selector expression to insert for `call` (source text, quoted when a string). */
export function guessSelector(call: OperationCall): string {
  const selection = selectionAt(call);
  const action = AstUtils.getContainerOfType(call, isActionDefinition);
  if (selection && (!selection.selector || isKnownAt(selection.selector, action))) {
    return selection.text;
  }
  // A selector-like parameter of the enclosing action
  return action?.parameters.find(p => SELECTOR_PARAMETER.test(p.name))?.name ?? '""';
}

/** Whether every name in `selector` means the same in all of `action` (or the event). */
const isKnownAt = (selector: Expression, action: ActionDefinition | undefined): boolean =>
  AstUtils.streamAst(selector).every(node => {
    if (isVariableReference(node)) return isProgram(node.variable?.ref?.$container);
    if (isParameterReference(node)) return node.parameter?.ref?.$container === action;
    return true;
  });

/**
 * The selector for `target` of a timeline-level action call: the string
 * argument passed to the action's selector-like parameter, else its first
 * string argument, else an empty string to fill in.
 */
function targetFor(call: OperationCall): string {
  const action = call.operationName?.ref;
  const index = isActionDefinition(action)
    ? action.parameters.findIndex(p => SELECTOR_PARAMETER.test(p.name))
    : -1;
  const candidate = index >= 0 ? call.args[index] : call.args.find(isStringLiteral);
  return isStringLiteral(candidate) ? JSON.stringify(candidate.value) : '""';
}

/** The edit of the 'Insert selectElement(…)' / 'Add target …' quick fix. */
export interface SelectElementFix {
  /** `Insert selectElement(…)` or `Add target …` */
  readonly title: string;
  /** LSP, 0-based; an insertion (start = end) */
  readonly range: Range;
  readonly newText: string;
}

/** The edit of the 'Insert selectElement' / 'Add target' quick fix for one diagnostic, if any. */
export function selectElementFix(
  document: LangiumDocument,
  diagnostic: Diagnostic
): SelectElementFix | undefined {
  if (
    !DEPENDENCY_CODES.has(String(diagnostic.code)) ||
    !messageText(diagnostic.message).includes("'selectedElement'")
  ) {
    return undefined;
  }
  const root = document.parseResult.value.$cstNode;
  if (!root) return undefined;
  const offset = document.textDocument.offsetAt(diagnostic.range.start);
  const leaf = CstUtils.findLeafNodeAtOffset(root, offset);
  const call = leaf ? AstUtils.getContainerOfType(leaf.astNode, isOperationCall) : undefined;
  if (!call?.$cstNode) return undefined;
  const start = call.$cstNode.range.start;

  // `at 0s..1s show("#a")`: no block to insert into, add a target to the event
  const event = call.$container;
  if (isTimedEvent(event) && event.action === call) {
    if (event.target !== undefined) return undefined;
    const selector = targetFor(call);
    return {
      title: `Add target ${selector}`,
      range: { start, end: start },
      newText: `target ${selector} `,
    };
  }

  // A sequence item, `stagger … with` and `run` hold one call: there is no list to insert into
  const place = call.$containerProperty;
  if (!place || !Array.isArray(Reflect.get(event, place))) return undefined;

  const selector = guessSelector(call);
  const lineText = document.textDocument.getText({
    start: { line: start.line, character: 0 },
    end: start,
  });
  // On its own line: insert a line above with the same indentation; inline: before it
  const separator = lineText.trim() === '' ? `\n${lineText}` : ' ';
  return {
    title: `Insert selectElement(${selector})`,
    range: { start, end: start },
    newText: `selectElement(${selector})${separator}`,
  };
}

export function selectElementCodeActions(
  document: LangiumDocument,
  diagnostics: readonly Diagnostic[]
): CodeAction[] {
  return diagnostics.flatMap(diagnostic => {
    const fix = selectElementFix(document, diagnostic);
    if (!fix) return [];
    return [
      {
        title: fix.title,
        kind: CodeActionKind.QuickFix,
        diagnostics: [diagnostic],
        isPreferred: true,
        edit: {
          changes: {
            [document.uri.toString()]: [{ range: fix.range, newText: fix.newText }],
          },
        },
      },
    ];
  });
}
