/** The type of an expression, as far as it is known before the presentation plays (spec 070). */
import {
  type Expression,
  isArrayLiteral,
  isEventActionDefinition,
  isVariableReference,
  type Parameter,
  type VariableDeclaration,
} from '../generated/ast.js';
import { handlerArguments } from '../utils/message-scope.js';
import { ANY, annotated, base, jsonType, LIST, literal, OBJECT, type Type } from './types.js';

const COMPARISONS: ReadonlySet<string> = new Set(['==', '!=', '<', '<=', '>', '>=']);

/** The type a parameter is declared with: its annotation, or the message that its action handles. */
export function declaredType(parameter: Parameter): Type {
  if (parameter.type) return annotated(parameter.type);
  const handler = parameter.$container;
  const message = isEventActionDefinition(handler) ? handler.message?.ref : undefined;
  const argument = message && handlerArguments(message)[parameter.$containerIndex ?? 0];
  return argument?.type ? annotated(argument.type) : ANY;
}

/**
 * The elements of the list that `expression` is, each with the place to report it: the element
 * itself, or the reference to the constant that has the list. Empty for what is no written list.
 */
export function itemsOf(
  expression: Expression
): readonly { readonly value: Expression; readonly node: Expression }[] {
  if (isArrayLiteral(expression)) {
    return expression.elements.map(value => ({ value, node: value }));
  }
  const constant = isVariableReference(expression) ? expression.variable?.ref?.value : undefined;
  return isArrayLiteral(constant)
    ? constant.elements.map(value => ({ value, node: expression }))
    : [];
}

/**
 * `constants`: the constants that are being followed, because one that refers to itself has no type
 * (its own check reports it).
 */
export function typeOf(
  expression: Expression | undefined,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): Type {
  const of = (part: Expression | undefined) => typeOf(part, constants);
  switch (expression?.$type) {
    case 'StringLiteral':
    case 'NumberLiteral':
      return literal(expression.value);
    case 'BooleanLiteral':
      return literal(String(expression.value) === 'true');
    // `2s` is a number of seconds
    case 'TimeValue':
      return base('number');
    case 'ObjectLiteral':
      return OBJECT;
    case 'ArrayLiteral':
      return LIST;
    case 'VariableReference': {
      const constant = expression.variable?.ref;
      if (!constant || constants.has(constant)) return ANY;
      return typeOf(constant.value, new Set([...constants, constant]));
    }
    case 'ParameterReference': {
      const parameter = expression.parameter?.ref;
      return parameter ? declaredType(parameter) : ANY;
    }
    case 'UnaryExpression':
      return base(expression.op === '!' ? 'boolean' : 'number');
    case 'BinaryExpression': {
      const { op } = expression;
      if (COMPARISONS.has(op)) return base('boolean');
      if (op !== '+' && op !== '&&' && op !== '||') return base('number');
      const sides = [jsonType(of(expression.left)), jsonType(of(expression.right))];
      if (op === '+') {
        if (sides.includes('string')) return base('string');
        return sides.every(side => side === 'number') ? base('number') : ANY;
      }
      // `&&` and `||` give one of their sides
      return sides.every(side => side === 'boolean') ? base('boolean') : ANY;
    }
    default:
      return ANY;
  }
}
