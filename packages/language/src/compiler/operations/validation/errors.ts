/**
 * Operation validation error types.
 *
 * Extracted verbatim from `operations/validator.ts` (W3 decomposition).
 */

/**
 * Base validation error
 */
export interface ValidationError {
  code: string;
  message: string;
  operationName: string;
  hint?: string;
}

/**
 * Unknown operation error (operation doesn't exist in registry)
 */
export interface UnknownOperationError extends ValidationError {
  code: 'UNKNOWN_OPERATION';
  suggestions: string[];
}

/**
 * Parameter count error (wrong number of arguments)
 */
export interface ParameterCountError extends ValidationError {
  code: 'PARAMETER_COUNT';
  expected: { min: number; max: number };
  actual: number;
}

/**
 * Missing dependency error (required dependency not available)
 */
export interface MissingDependencyError extends ValidationError {
  code: 'MISSING_DEPENDENCY';
  dependencyName: string;
  requiredType: string;
}

/**
 * Union of all validation error types
 */
export type OperationValidationError =
  UnknownOperationError | ParameterCountError | MissingDependencyError;
