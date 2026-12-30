/**
 * Operation Completion Module
 *
 * Provides code completion for Eligius operations inside action blocks.
 * Operations are loaded from the operation registry and presented with
 * descriptions, parameter information, and proper sorting.
 */

import type { CompletionContext } from 'langium/lsp';
import { type CompletionItem, CompletionItemKind } from 'vscode-languageserver';
import { hostOperations, hostSignature } from '../compiler/operations/host-operations.js';
import type { OperationParameter } from '../compiler/operations/index.js';
import { getAllOperations } from './registry.js';

/**
 * Get operation completions for the current context
 *
 * Returns a list of CompletionItems for all available Eligius operations,
 * excluding filtered operations (those handled by DSL keywords).
 *
 * @param context - Langium completion context
 * @returns Array of completion items for operations
 */
export function getOperationCompletions(context: CompletionContext): CompletionItem[] {
  // Load all operations from registry (already filtered and sorted)
  const operations = getAllOperations();

  // Idea #24: the host operations the program declares in its extensions import
  const host: CompletionItem[] = hostOperations(context.document.parseResult.value).map(
    declaration => {
      const signature = hostSignature(declaration);
      const parameters = signature.parameters
        .map(p => (p.required ? p.name : `${p.name}?`))
        .join(', ');
      return {
        label: `${declaration.name} (host operation)`,
        insertText: declaration.name,
        filterText: declaration.name,
        kind: CompletionItemKind.Function,
        sortText: declaration.name.toLowerCase(),
        detail: `${declaration.name}(${parameters})`,
        documentation: { kind: 'markdown' as const, value: signature.description },
      };
    }
  );

  // Map each operation to a CompletionItem
  return [
    ...host,
    ...operations.map((operation): CompletionItem => {
      // Build documentation markdown with description, parameters, and outputs
      const documentation = buildOperationDocumentation(
        operation.description,
        operation.parameters,
        operation.outputs.map(output => output.name)
      );

      return {
        label: `${operation.systemName} (operation)`, // Suffix with "(operation)" for clarity
        insertText: operation.systemName, // Insert only the name (without suffix)
        filterText: operation.systemName, // Filter by name only (without suffix)
        kind: CompletionItemKind.Function,
        sortText: operation.systemName.toLowerCase(), // Sort alphabetically by name (case-insensitive)
        detail: 'Eligius operation',
        documentation: {
          kind: 'markdown',
          value: documentation,
        },
      };
    }),
  ];
}

/**
 * Build markdown documentation for an operation
 *
 * Formats operation description, parameters, and outputs into a rich
 * markdown string for display in completion tooltips.
 *
 * @param description - Operation description
 * @param parameters - Array of parameter metadata
 * @param outputs - Names of the outputs
 * @returns Formatted markdown string
 */
function buildOperationDocumentation(
  description: string,
  parameters: readonly OperationParameter[],
  outputs: string[]
): string {
  let doc = `${description}\n\n`;

  // Add parameters section
  if (parameters.length > 0) {
    doc += '**Parameters:**\n\n';
    for (const param of parameters) {
      const typeStr = param.type.map(t => (typeof t === 'string' ? t : t.value)).join(' | ');
      const requiredStr = param.required ? '(required)' : '(optional)';
      doc += `- \`${param.name}\`: ${typeStr} ${requiredStr}\n`;
    }
    doc += '\n';
  }

  // Add outputs section
  if (outputs.length > 0) {
    doc += '**Outputs:**\n\n';
    for (const output of outputs) {
      doc += `- \`${output}\`\n`;
    }
    doc += '\n';
  }

  return doc.trim();
}
