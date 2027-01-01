/**
 * Variable Completion Module
 *
 * Provides code completion for system scope variables (@@) in Eligian DSL.
 * Variables are filtered based on cursor context (inside loop, action, etc.)
 */

import type { CompletionContext } from 'langium/lsp';
import { type CompletionItem, CompletionItemKind } from 'vscode-languageserver';
import { engineNamesAt, itemNamesAt, type ScopeName } from '../utils/scope-names.js';
import type { CursorContext } from './context.js';

const AVAILABLE_IN: Readonly<Record<ScopeName['availableIn'], string>> = {
  always: 'all contexts',
  action: 'action',
  loop: 'loop',
  item: 'loop and stagger',
};

/**
 * Get variable completions for the current context
 *
 * Returns a list of CompletionItems for system scope variables (@@),
 * filtered based on cursor context (loop variables only in loops, etc.)
 *
 * @param _context - Langium completion context (unused for now)
 * @param cursorContext - Cursor context from detectContext()
 * @returns Array of completion items for variables
 */
export function getVariableCompletions(
  _context: CompletionContext,
  cursorContext: CursorContext
): CompletionItem[] {
  const completions: CompletionItem[] = [];

  const { node } = cursorContext;
  for (const name of itemNamesAt(node)) {
    completions.push({
      label: name,
      kind: CompletionItemKind.Variable,
      sortText: `3_${name}`, // Sort with other variables
      detail: 'any (loop variable)',
      documentation: {
        kind: 'markdown',
        value: `**${name}** (any)\n\nThe current item of the \`for (${name} in ...)\` loop or the \`stagger\` around it.`,
      },
    });
  }

  const availableVariables = engineNamesAt(node, cursorContext.isInsideAction);

  // Map each variable to a CompletionItem
  for (const variable of availableVariables) {
    // Build documentation markdown
    const documentation = `**${variable.name}** (${variable.type})

${variable.description}

**Available in:** ${AVAILABLE_IN[variable.availableIn]}`;

    completions.push({
      label: variable.name,
      kind: CompletionItemKind.Variable,
      sortText: `3_${variable.name}`, // Prefix '3_' ensures variables sort after actions ('2_')
      detail: variable.type,
      documentation: {
        kind: 'markdown',
        value: documentation,
      },
    });
  }

  return completions;
}
