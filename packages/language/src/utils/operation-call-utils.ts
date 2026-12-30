/**
 * Utility functions for working with OperationCall nodes
 */

import type { OperationCall } from '../generated/ast.js';

/**
 * Get the name from an OperationCall.
 *
 * After Feature 007, operationName is a cross-reference (Reference<ActionDefinition>).
 * This function extracts the string name from the reference using $refText.
 *
 * Works for both:
 * - Custom action calls: ref resolves to ActionDefinition
 * - Built-in operations: ref is undefined
 *
 * @param call - The OperationCall node
 * @returns The operation or action name; '' when the call has none, which the generated type does
 *   not say: after a syntax error (`run ("#t")` while typing) the parser returns such a call
 */
export function getOperationCallName(call: OperationCall): string {
  return call.operationName?.$refText ?? '';
}
