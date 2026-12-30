/**
 * The operations that completion offers: the compiler's registry without the ones that a keyword
 * writes. Its parameters are in the order of a call.
 */
import { OPERATION_REGISTRY, type OperationSignature } from '../compiler/operations/index.js';

/** Written with `break`, `continue` and `for` */
const KEYWORD_OPERATIONS: ReadonlySet<string> = new Set([
  'breakForEach',
  'continueForEach',
  'forEach',
]);

const COMPLETION_OPERATIONS: readonly OperationSignature[] = Object.values(OPERATION_REGISTRY)
  .filter(operation => !KEYWORD_OPERATIONS.has(operation.systemName))
  .sort((a, b) => a.systemName.localeCompare(b.systemName));

/** Sorted by name */
export const getAllOperations = (): readonly OperationSignature[] => COMPLETION_OPERATIONS;
