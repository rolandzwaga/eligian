/** Whether the values that an operator gets are numbers, where it calculates with them. */
import { ARITHMETIC_OPERATORS } from '../compiler/expression-evaluator.js';
import { getConcatOperands } from '../compiler/runtime-concat.js';
import {
  type BinaryExpression,
  type Expression,
  isBinaryExpression,
  type UnaryExpression,
} from '../generated/ast.js';
import { writtenType } from './check-control-flow.js';
import { typeOf } from './expression-types.js';
import { members } from './types.js';

export type OperatorExpression = BinaryExpression | UnaryExpression;

/** What `expression` calculates with; nothing when it compares, or joins texts */
export const calculatedWith = (expression: OperatorExpression): readonly Expression[] =>
  (isBinaryExpression(expression)
    ? ARITHMETIC_OPERATORS.has(expression.op) && !getConcatOperands(expression)
      ? [expression.left, expression.right]
      : []
    : expression.op === '-'
      ? [expression.operand]
      : []
  ).filter(operand => operand !== undefined);

const isNoNumber = (text: unknown): boolean =>
  typeof text === 'string' && (text.trim() === '' || Number.isNaN(Number(text)));

/** The divisor of `n / 0` and `n % 0` */
export const divisorOf = (expression: OperatorExpression): Expression | undefined =>
  isBinaryExpression(expression) && (expression.op === '/' || expression.op === '%')
    ? expression.right
    : undefined;

export function dividesByZero(expression: OperatorExpression): string | undefined {
  const divisor = divisorOf(expression);
  const type = divisor && typeOf(divisor);
  return type?.kind === 'literal' && type.value === 0
    ? `Dividing by 0 gives ${isBinaryExpression(expression) && expression.op === '%' ? 'no number' : 'an infinite number'}`
    : undefined;
}

/**
 * The operand that is no number. A text that is read while playing can have a number in it, such as
 * that of a form field, so that one is only reported when every text it can be is known.
 */
export function notANumber(
  expression: OperatorExpression
): { readonly operand: Expression; readonly message: string } | undefined {
  for (const operand of calculatedWith(expression)) {
    const written = writtenType(operand);
    const type = typeOf(operand);
    const onlyTexts = members(type).every(
      each => each.kind === 'literal' && isNoNumber(each.value)
    );
    if ((written === undefined || written === 'number') && !onlyTexts) continue;
    const hint =
      expression.op === '+' && (onlyTexts || written === 'string')
        ? '. To join texts, start with one: "" + a + b, or give a parameter the type string'
        : '';
    return {
      operand,
      message: `Operator '${expression.op}' calculates with numbers, and this is a value of type ${written ?? 'string'}${hint}`,
    };
  }
  return undefined;
}
