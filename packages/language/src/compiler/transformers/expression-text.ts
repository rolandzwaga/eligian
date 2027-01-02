/**
 * The text of an expression with runtime values, as Eligius' `when` and `evaluate` read it
 * (`parseExpression` of `eligius/metadata`):
 *
 *   or         := and ('||' and)*
 *   and        := comparison ('&&' comparison)*
 *   comparison := join (('==' | '!=' | '>=' | '<=' | '>' | '<') join)?
 *   join       := sum ('~' sum)*
 *   sum        := product (('+' | '-') product)*
 *   product    := unary (('*' | '/' | '%') unary)*
 *   unary      := ('!' | '-') unary | power
 *   power      := primary ('**' unary)?
 *   primary    := '(' or ')' | operand
 *
 * Operands are numbers, quoted texts, `true`/`false`/`null`, and property chains starting with
 * `$operationdata.`, `$globaldata.` or `$scope.`. `+` adds numbers and `~` joins texts, so a `+`
 * that concatenates becomes `~`. What is constant is worked out here.
 *
 * This is separate from `transformExpression`, whose JsonValue output is used for operation
 * arguments.
 */
import { Effect } from 'effect';
import type { TransformError } from '../../errors/index.js';
import type { Expression } from '../../generated/ast.js';
import { quoted } from '../../utils/condition-text.js';
import { evaluateExpression } from '../expression-evaluator.js';
import { getConcatOperands } from '../runtime-concat.js';
import type { JsonValue } from '../types/eligius-ir.js';
import type { ScopeContext } from './scope.js';
import { getSourceLocation } from './source-location.js';

type Literal = string | number | boolean | null;

/** A sub-expression: a compile-time literal, or expression text with its outermost operator. */
export type ExpressionPart =
  | { readonly kind: 'literal'; readonly value: Literal }
  | { readonly kind: 'text'; readonly text: string; readonly op?: string };

/** What gives the property chain of a reference (`transformExpression`) */
type TransformReference = (
  expr: Expression,
  scope: ScopeContext
) => Effect.Effect<JsonValue, TransformError>;

const comparisonOperators = new Set(['==', '!=', '>=', '<=', '>', '<']);

/** How strongly the operators between two values bind */
const precedence: ReadonlyMap<string, number> = new Map([
  ['||', 1],
  ['&&', 2],
  ...[...comparisonOperators].map(op => [op, 3] as const),
  ['~', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['%', 6],
  ['**', 7],
]);

/** The `op` of a value with a `-` or a `!` in front of it */
const NEGATE = 'negate';
const NOT = 'not';

/** The text of `expr`, or its value when it is constant */
export const expressionText = (
  expr: Expression,
  scope: ScopeContext,
  transformReference: TransformReference
): Effect.Effect<ExpressionPart, TransformError> =>
  Effect.gen(function* () {
    const textOf = (part: Expression) => expressionText(part, scope, transformReference);
    const constants = new Map([
      ...scope.programConstants.entries(),
      ...scope.scopedConstants.entries(),
    ]);
    const folded = evaluateExpression(expr, constants);
    if (folded.canEvaluate) {
      const value = folded.value!;
      if (typeof value === 'object' && value !== null) {
        return yield* fail(
          expr,
          `${Array.isArray(value) ? 'Array' : 'Object'} values cannot be used in an expression with runtime values`
        );
      }
      return { kind: 'literal' as const, value };
    }
    if (folded.error?.invalid) {
      // All-constant but invalid (e.g. `10 % 0`, `"a" - 1`): report the real cause
      return yield* fail(expr, folded.error.reason);
    }

    switch (expr.$type) {
      case 'BinaryExpression': {
        const op = getConcatOperands(expr) ? '~' : expr.op;
        const left = yield* operandText(yield* textOf(expr.left), op, 'left', expr.left);
        const right = yield* operandText(yield* textOf(expr.right), op, 'right', expr.right);
        return { kind: 'text' as const, text: `${left} ${op} ${right}`, op };
      }

      case 'UnaryExpression': {
        const operand = yield* operandText(
          yield* textOf(expr.operand),
          expr.op === '-' ? NEGATE : NOT,
          'right',
          expr.operand
        );
        return {
          kind: 'text' as const,
          text: `${expr.op}${operand}`,
          op: expr.op === '-' ? NEGATE : NOT,
        };
      }

      case 'NullLiteral':
        return { kind: 'literal' as const, value: null };

      case 'PropertyChainReference':
      case 'VariableReference':
      case 'SystemPropertyReference':
      case 'ParameterReference': {
        const chain = yield* transformReference(expr, scope);
        return typeof chain === 'string'
          ? { kind: 'text' as const, text: chain }
          : yield* fail(expr, 'Reference did not resolve to a property chain');
      }

      default:
        return yield* fail(
          expr,
          `${expr.$type} is not supported in an expression with runtime values; use a value, a reference or an operator`
        );
    }
  });

/** Where the operand with `op` needs parentheses to stay one operand of `parentOp` */
function needsParentheses(op: string, parentOp: string, side: 'left' | 'right'): boolean {
  if (parentOp === '**') return true;
  // `--a` is no expression
  if (op === NEGATE || op === NOT) return op === NEGATE && parentOp === NEGATE;
  if (parentOp === NEGATE || parentOp === NOT) return true;
  const [own, parent] = [precedence.get(op) ?? 0, precedence.get(parentOp) ?? 0];
  // Not needed for `a || b && c`, but easier to read
  if (parent < 3) return own < 3 && op !== parentOp;
  // Comparisons do not chain
  return own < parent || (own === parent && (side === 'right' || parent === 3));
}

const operandText = (
  part: ExpressionPart,
  parentOp: string,
  side: 'left' | 'right',
  expr: Expression
): Effect.Effect<string, TransformError> => {
  if (part.kind === 'literal') return literalText(part.value, expr);
  const isOne = part.op === undefined || !needsParentheses(part.op, parentOp, side);
  return Effect.succeed(isOne ? part.text : `(${part.text})`);
};

const literalText = (value: Literal, expr: Expression): Effect.Effect<string, TransformError> =>
  typeof value === 'string'
    ? Effect.succeed(quoted(value))
    : typeof value === 'number' && !Number.isFinite(value)
      ? fail(expr, `Number ${value} cannot be used in an expression with runtime values`)
      : Effect.succeed(String(value));

const fail = (expr: Expression, message: string) =>
  Effect.fail({
    _tag: 'TransformError' as const,
    kind: 'InvalidExpression' as const,
    message,
    location: getSourceLocation(expr),
  });
