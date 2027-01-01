/**
 * T215: Parameter type validation.
 *
 * Extracted verbatim from `operations/validator.ts` (W3 decomposition); the
 * one pre-existing `useOptionalChain` warning on `inferArgumentType` was fixed
 * during the move (behavior-equivalent — `$type` is a plain property).
 */

import { PARAMETER_JSON_TYPES } from 'eligius/metadata';
import { findSimilar } from '../../utils/string-similarity.js';
import type { OperationSignature } from '../index.js';
import { isConstantValueArray } from '../types.js';
import type { ParameterTypeError } from './errors.js';

/**
 * Infer the type of an argument expression based on its AST node type.
 *
 * Note: This is compile-time type inference. PropertyChainReferences and
 * expressions resolve at runtime, so we can't fully validate them.
 *
 * @param arg - The argument expression AST node
 * @returns The inferred type string
 */
export function inferArgumentType(arg: any): string {
  if (!arg?.$type) return 'unknown';

  switch (arg.$type) {
    case 'StringLiteral':
      return 'string';
    case 'NumberLiteral':
    // Idea #10: `2s` is a number of seconds; outside a const it gets one
    // placement error from the timeline validator, not a type error too
    case 'TimeValue':
      return 'number';
    case 'BooleanLiteral':
      return 'boolean';
    case 'NullLiteral':
      return 'null';
    case 'ObjectLiteral':
      return 'object';
    case 'ArrayLiteral':
      return 'array';
    case 'PropertyChainReference':
    case 'ParameterReference':
    case 'SystemPropertyReference':
    case 'VariableReference':
      return 'property-chain'; // Runtime value, can't validate type
    case 'BinaryExpression':
    case 'UnaryExpression':
      return 'expression'; // Runtime evaluation
    default:
      return 'unknown';
  }
}

/**
 * Check if an argument type is compatible with expected parameter type.
 *
 * Compatibility rules:
 * - 'property-chain' and 'expression' are compatible with any type (runtime values)
 * - every other type matches the parameter types that Eligius writes as that JSON type
 * - Constant values must match exactly
 * - For multi-type parameters (e.g., ['array', 'string']), checks if argument matches ANY of the types
 *
 * @param argType - The inferred argument type
 * @param paramType - The expected parameter type from signature (ParameterType[] or ConstantValue[])
 * @returns True if compatible, false otherwise
 */
function isTypeCompatible(argType: string, paramType: string[] | any[]): boolean {
  // Runtime values (property chains, expressions) can't be validated at compile time
  if (argType === 'property-chain' || argType === 'expression') {
    return true;
  }

  // Check if paramType is an array
  if (Array.isArray(paramType)) {
    // Empty array shouldn't happen, but handle it
    if (paramType.length === 0) {
      return false;
    }

    // Check if it's ConstantValue[] (array of objects)
    if (typeof paramType[0] === 'object' && 'value' in paramType[0]) {
      // A string literal is checked against the list in `validateParameterTypes`
      // (spec 060 FR-005), as are literals that are no text; the rest are runtime values
      return true;
    }

    // It's ParameterType[] - check if argument matches ANY of the types
    for (const singleType of paramType) {
      if (isTypeSingleCompatible(argType, singleType as string)) {
        return true; // Matches at least one type
      }
    }

    return false; // Doesn't match any of the allowed types
  }

  // Fallback: treat as single type string (shouldn't happen with new type system)
  return isTypeSingleCompatible(argType, paramType as string);
}

const NOT_A_TEXT: ReadonlySet<string> = new Set(['number', 'boolean', 'object', 'array']);

/** They only exist at runtime: a literal of their JSON type is something else */
const RUNTIME_ONLY: ReadonlySet<string> = new Set([
  'jQuery',
  'RegExp',
  'Element',
  'Text',
  'Comment',
  'Document',
  'DocumentFragment',
]);

/** Whether a literal of type `argType` is how a configuration writes one `ParameterType:<name>`. */
function isTypeSingleCompatible(argType: string, paramType: string): boolean {
  if (argType === 'null') return true; // Left out, or refused by the check of required parameters
  const name = paramType.replace(/^ParameterType:/, '');
  // The content of an element (`setElementContent`): jQuery writes a number as its text
  if (name === 'Text' && argType === 'number') return true;
  return (
    !RUNTIME_ONLY.has(name) &&
    PARAMETER_JSON_TYPES[name as keyof typeof PARAMETER_JSON_TYPES] === argType
  );
}

/**
 * Validate parameter types for an operation call.
 * Checks if argument types match expected parameter types.
 *
 * Note: This performs compile-time validation only. Property chains and
 * expressions that resolve at runtime cannot be fully validated.
 *
 * @param signature - The operation signature from registry
 * @param args - The argument expression AST nodes
 * @param typeOf - The type of an argument; `property-chain` for what is only known while playing
 * @returns Array of ParameterTypeError for any type mismatches, empty if valid
 *
 * @example
 * const signature = OPERATION_REGISTRY['addClass'];
 * const args = [{ $type: 'NumberLiteral', value: 123 }]; // Wrong type!
 * const errors = validateParameterTypes(signature, args);
 * // errors[0].message = "Parameter 'className' expects type 'ParameterType:className' but got 'number'"
 */
export function validateParameterTypes(
  signature: OperationSignature,
  args: any[],
  typeOf: (arg: any) => string = inferArgumentType
): ParameterTypeError[] {
  const errors: ParameterTypeError[] = [];

  // Validate each argument against its corresponding parameter
  for (let i = 0; i < args.length && i < signature.parameters.length; i++) {
    const arg = args[i];
    const param = signature.parameters[i];

    // Spec 060 FR-005: a string literal for a constant-list parameter must be one of its values
    if (isConstantValueArray(param.type) && arg?.$type === 'StringLiteral') {
      const allowed = param.type.map(c => c.value);
      if (!allowed.includes(arg.value)) {
        const similar = findSimilar(arg.value, allowed);
        errors.push({
          code: 'PARAMETER_TYPE',
          operationName: signature.systemName,
          message: `Parameter '${param.name}' of '${signature.systemName}' expects one of: ${allowed.join(', ')}; got "${arg.value}"`,
          parameterIndex: i,
          parameterName: param.name,
          expectedType: `one of: ${allowed.join(', ')}`,
          actualType: 'string',
          hint: similar.length > 0 ? `Did you mean: ${similar.join(', ')}?` : undefined,
        });
      }
      continue;
    }

    const argType = typeOf(arg);
    // None of the lists has such a value
    if (isConstantValueArray(param.type) && NOT_A_TEXT.has(argType)) {
      const allowed = param.type.map(c => c.value).join(', ');
      errors.push({
        code: 'PARAMETER_TYPE',
        operationName: signature.systemName,
        message: `Parameter '${param.name}' of '${signature.systemName}' expects one of: ${allowed}; got a value of type ${argType}`,
        parameterIndex: i,
        parameterName: param.name,
        expectedType: `one of: ${allowed}`,
        actualType: argType,
      });
      continue;
    }

    const isCompatible = isTypeCompatible(argType, param.type);

    if (!isCompatible) {
      // Format expected type for error message
      let expectedType: string;
      if (Array.isArray(param.type)) {
        // Check if it's ConstantValue[] or ParameterType[]
        if (
          param.type.length > 0 &&
          typeof param.type[0] === 'object' &&
          'value' in param.type[0]
        ) {
          // ConstantValue[]
          expectedType = `one of: ${param.type.map((c: any) => c.value).join(', ')}`;
        } else {
          // ParameterType[] - could be multi-type (e.g., ['array', 'string'])
          expectedType =
            param.type.length === 1
              ? (param.type[0] as string)
              : `${(param.type as string[]).join(' or ')}`;
        }
      } else {
        // Shouldn't happen with new type system, but handle it
        expectedType = param.type as string;
      }

      errors.push({
        code: 'PARAMETER_TYPE',
        operationName: signature.systemName,
        message: `Parameter '${param.name}' expects type '${expectedType}' but got '${argType}'`,
        parameterIndex: i,
        parameterName: param.name,
        expectedType: expectedType.toString(),
        actualType: argType,
        hint: `Provide a ${expectedType} value for parameter '${param.name}'`,
      });
    }
  }

  return errors;
}
