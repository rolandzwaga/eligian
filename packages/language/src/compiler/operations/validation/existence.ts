/**
 * T213: Operation existence validation.
 *
 * Extracted verbatim from `operations/validator.ts` (W3 decomposition).
 */

import type { AstNode } from 'langium';
import { hasOperation, OPERATION_REGISTRY, suggestSimilarOperations } from '../index.js';
import type { UnknownOperationError } from './errors.js';

/**
 * Check if an operation exists in the registry.
 * Returns an error with typo suggestions if not found.
 *
 * @param operationName - The operation name to validate
 * @param context - A node of the calling document, whose host operations exist too
 * @param suggest - Finds the names to suggest (default: similar built-in operations)
 * @returns UnknownOperationError if operation doesn't exist, undefined otherwise
 *
 * @example
 * const error = validateOperationExists('adClass'); // typo
 * // error.suggestions = ['addClass', 'toggleClass', 'removeClass']
 */
export function validateOperationExists(
  operationName: string,
  context?: AstNode,
  suggest: (unknownName: string) => string[] = suggestSimilarOperations
): UnknownOperationError | undefined {
  // `context`: its program's host operations (idea #24) exist too
  if (hasOperation(operationName, context)) {
    return undefined; // Operation exists, no error
  }

  // Operation doesn't exist - provide suggestions
  const suggestions = suggest(operationName);

  const error: UnknownOperationError = {
    code: 'UNKNOWN_OPERATION',
    operationName,
    message: `Unknown operation: "${operationName}"`,
    suggestions,
    hint:
      suggestions.length > 0
        ? `Did you mean: ${suggestions.join(', ')}?`
        : `Available operations: ${getAllOperationNames().slice(0, 5).join(', ')}, ...`,
  };

  return error;
}

/**
 * Get all available operation names (sorted)
 */
export function getAllOperationNames(): string[] {
  return Object.keys(OPERATION_REGISTRY).sort();
}
