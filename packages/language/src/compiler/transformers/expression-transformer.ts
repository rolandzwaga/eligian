/**
 * Expression transformation (Langium Expression → JsonValue).
 *
 * Extracted verbatim from `ast-transformer.ts` as part of the W2 decomposition
 * (CODE_ANALYSIS).
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import { type Expression, isProgram, isVariableDeclaration } from '../../generated/ast.js';
import { timeArgument } from '../../typing/time-values.js';
import { runtimeVariableName } from '../../utils/local-constants.js';
import {
  isTimeConstant,
  isTimeExpression,
  TIME_VALUE_PLACEMENT_MESSAGE,
  timeConstantMisuseMessage,
} from '../../utils/time-constants.js';
import { evaluateExpression, resolveConstant } from '../expression-evaluator.js';
import {
  getConcatOperands,
  RUNTIME_CONCAT_OPERAND_MESSAGE,
  RUNTIME_EXPRESSION_CONTEXT_MESSAGE,
} from '../runtime-concat.js';
import type { ConstantMap } from '../types/constant-folding.js';
import type { JsonValue } from '../types/eligius-ir.js';
import { expressionText } from './expression-text.js';
import { registerRuntimeConcat, registerRuntimeExpression } from './runtime-values.js';
import { createEmptyScope, type ScopeContext } from './scope.js';
import { getSourceLocation } from './source-location.js';

/**
 * Transform Expression → JsonValue
 *
 * Handles all expression types:
 * - Literals: strings, numbers, booleans, null
 * - Object literals: { key: value, ... }
 * - Array literals: [value1, value2, ...]
 * - Property chain references: $scope.currentItem
 * - System property references: @@currentItem (T229-T232)
 * - Variable references: @varName (T233)
 * - Parameter references: paramName (T231)
 * - Binary expressions: 10 + 5
 */
export const transformExpression = (
  expr: Expression,
  scope: ScopeContext = createEmptyScope()
): Effect.Effect<JsonValue, TransformError> =>
  Effect.gen(function* () {
    if (isTimeExpression(expr)) {
      const { value, error } = timeArgument(expr);
      if (value !== undefined) return value;
      if (error !== undefined) {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidExpression' as const,
          message: error,
          location: getSourceLocation(expr),
        });
      }
    }
    switch (expr.$type) {
      case 'StringLiteral':
        return expr.value;

      case 'NumberLiteral':
        return expr.value;

      case 'BooleanLiteral':
        return expr.value;

      case 'NullLiteral':
        return null;

      case 'ObjectLiteral': {
        const obj: Record<string, JsonValue> = {};
        for (const prop of expr.properties) {
          const key = typeof prop.key === 'string' ? prop.key : prop.key;
          const value = yield* transformExpression(prop.value, scope);
          obj[key] = value;
        }
        return obj;
      }

      case 'ArrayLiteral': {
        const arr: JsonValue[] = [];
        for (const element of expr.elements) {
          const value = yield* transformExpression(element, scope);
          arr.push(value);
        }
        return arr;
      }

      case 'PropertyChainReference': {
        // Property chain reference: $scope.currentItem
        // The grammar consumes the '$' separately, so restore it: Eligius only
        // resolves chains starting with $operationdata., $globaldata. or $scope.
        const staggerValue = evaluateExpression(expr, scope.scopedConstants);
        if (staggerValue.canEvaluate) return staggerValue.value ?? null;
        return `$${expr.scope}.${expr.properties.join('.')}`;
      }

      case 'VariableReference': {
        // Variable reference: @varName (T233)
        // CONSTANT FOLDING: Check if this is a constant first
        if (!expr.variable?.ref) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: `Undefined variable reference (linking failed)`,
            location: getSourceLocation(expr),
          });
        }

        const varName = expr.variable.ref.name;

        // Inline a constant only if it is the declaration this reference links
        // to: action-scoped constants first (more specific scope), then global
        // ones. A non-foldable local that shadows a global const of the same
        // name is not in either map under its own declaration, so it falls
        // through to a runtime variable instead of inlining the global's value.
        const constant = resolveConstant(expr, scope.scopedConstants, scope.programConstants);
        if (constant) {
          return constant.value;
        }

        // Idea #10: a time constant has no runtime value
        if (isVariableDeclaration(expr.variable.ref) && isTimeConstant(expr.variable.ref)) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: timeConstantMisuseMessage(varName),
            location: getSourceLocation(expr),
          });
        }

        // Program-level variables are stored in global data (see the setData
        // init action in ast-transformer.ts)
        if (!isVariableDeclaration(expr.variable.ref) || isProgram(expr.variable.ref.$container)) {
          return `$globaldata.${varName}`;
        }

        // Otherwise, it's a runtime scope variable
        return `$scope.variables.${runtimeVariableName(expr.variable.ref)}`;
      }

      case 'SystemPropertyReference': {
        // System property reference: @@varName (T232)
        // Compiles to $scope.varName, with optional property access:
        //   @@currentItem.label → $scope.currentItem.label
        const staggerValue = evaluateExpression(expr, scope.scopedConstants);
        if (staggerValue.canEvaluate) return staggerValue.value ?? null;

        const suffix = expr.properties?.length ? `.${expr.properties.join('.')}` : '';
        // The variable of a loop: the innermost loop with that name counts
        const loop = [...scope.loops].reverse().find(({ itemName }) => itemName === expr.name);
        if (!loop) return `$scope.${expr.name}${suffix}`;
        return loop === scope.loops[scope.loops.length - 1]
          ? `$scope.currentItem${suffix}`
          : `$scope.variables.${loop.savedAs}${suffix}`;
      }

      case 'ParameterReference': {
        // Parameter reference: bare identifier (T231)
        // Compiles to $operationdata.paramName OR $operationData.eventArgs.n (Feature 028 - T020)
        // Now uses cross-reference to Parameter
        if (!expr.parameter?.ref) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: `Undefined parameter reference (linking failed)`,
            location: getSourceLocation(expr),
          });
        }

        // Validation: parameter references only valid inside actions
        // (This is now enforced by ScopeProvider, but double-check here)
        if (!scope.inActionBody) {
          return yield* Effect.fail({
            _tag: 'TransformError' as const,
            kind: 'InvalidExpression' as const,
            message: `Parameter reference '${expr.parameter.ref.name}' is only valid inside action bodies`,
            location: getSourceLocation(expr),
          });
        }

        const paramName = expr.parameter.ref.name;

        // T020: Check if this is an event action parameter (use index instead of name)
        if (scope.eventActionParameters?.has(paramName)) {
          const index = scope.eventActionParameters.get(paramName)!;
          // Dot-index, NOT bracket: eligius resolves property chains by splitting
          // on '.' and doing plain key access (get-property-chain-value.ts) — it
          // has no bracket parsing, so `eventArgs[0]` looks up the literal key
          // "eventArgs[0]" (undefined). `eventArgs.0` resolves the array element
          // (arrays index by string key). Verified in-engine via the tour's Engine
          // Reach `on event` round-trip (ch5OnPing reads eventArgs.0).
          return `$operationData.eventArgs.${index}`;
        }

        // Regular action parameter (use name)
        return `$operationdata.${paramName}`;
      }

      case 'BinaryExpression': {
        // Runtime string concatenation: "#" + slideId (runtime-concat.ts).
        // Constant concatenations ("a" + "b", "v" + @VERSION) still fold below.
        const concatOperands = getConcatOperands(expr);
        if (concatOperands && !evaluateExpression(expr, constantsInScope(scope)).canEvaluate) {
          return yield* transformRuntimeConcat(expr, concatOperands, scope);
        }
        return yield* transformOperator(expr, scope);
      }

      case 'UnaryExpression':
        return yield* transformOperator(expr, scope);

      case 'TimeValue':
        // `7s` means something as a time constant's value, and as an argument that is a time
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidExpression' as const,
          message: TIME_VALUE_PLACEMENT_MESSAGE,
          location: getSourceLocation(expr),
        });

      default:
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidExpression' as const,
          message: `Unknown expression type: ${(expr as any).$type}`,
          location: getSourceLocation(expr),
        });
    }
  });

/**
 * Transform a runtime string concatenation into a placeholder for its result.
 *
 * Each operand is transformed on its own, so a non-string operation inside the
 * chain (`"a" + (x * 2)`) is calculated first. Constant operands become
 * strings at compile time with JavaScript's `+` semantics; runtime operands stay
 * property chains for `concatenateStrings` to join (a runtime null/undefined
 * becomes an empty string there, as in Array.join).
 */
const transformRuntimeConcat = (
  expr: Expression,
  operands: readonly Expression[],
  scope: ScopeContext
): Effect.Effect<JsonValue, TransformError> =>
  Effect.gen(function* () {
    const parts: JsonValue[] = [];
    let previousIsConstant = false;
    for (const operand of operands) {
      const value = yield* transformExpression(operand, scope);
      if (value !== null && typeof value === 'object') {
        return yield* Effect.fail({
          _tag: 'TransformError' as const,
          kind: 'InvalidExpression' as const,
          message: RUNTIME_CONCAT_OPERAND_MESSAGE,
          location: getSourceLocation(operand),
        });
      }
      const constant = evaluateExpression(operand, constantsInScope(scope));
      const part = constant.canEvaluate ? String(value) : value;
      // Merge adjacent constant parts: ["#", "item-"] → ["#item-"]
      if (constant.canEvaluate && previousIsConstant) {
        parts[parts.length - 1] = `${parts[parts.length - 1]}${part}`;
      } else {
        parts.push(part);
      }
      previousIsConstant = constant.canEvaluate;
    }

    if (!scope.runtimeConcats) {
      return yield* notHere(expr);
    }
    return registerRuntimeConcat(scope.runtimeConcats, parts);
  });

/** Program and action-scoped constants visible to an expression (scoped ones win). */
const constantsInScope = (scope: ScopeContext): ConstantMap =>
  new Map([...scope.programConstants.entries(), ...scope.scopedConstants.entries()]);

/**
 * An operator expression: its value when it is constant, else a placeholder for the value that
 * Eligius' `evaluate` gives (see runtime-values.ts). An all-constant expression without a valid
 * value (division by zero, a wrong type) is an error.
 */
const transformOperator = (
  expr: Expression,
  scope: ScopeContext
): Effect.Effect<JsonValue, TransformError> =>
  Effect.gen(function* () {
    const part = yield* expressionText(expr, scope, transformExpression);
    if (part.kind === 'literal') return part.value;
    return scope.runtimeConcats
      ? registerRuntimeExpression(scope.runtimeConcats, part.text)
      : yield* notHere(expr);
  });

/** An expression with runtime values where the compiler cannot put the operations for it */
const notHere = (expr: Expression) =>
  Effect.fail({
    _tag: 'TransformError' as const,
    kind: 'InvalidExpression' as const,
    message: RUNTIME_EXPRESSION_CONTEXT_MESSAGE,
    location: getSourceLocation(expr),
  });
