/**
 * When a place in a list of operations is reached (spec 071): the conditions of the `if`s around
 * it, as conditions on names. A parameter has its own name, what is read while playing is named by
 * its text, and what cannot be worked out is unknown.
 */
import { type AstNode, AstUtils } from 'langium';
import { getOperationSignature } from '../compiler/operations/index.js';
import {
  type ActionDefinition,
  type Expression,
  isIfStatement,
  isObjectLiteral,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isVariableReference,
  type VariableDeclaration,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import {
  ALWAYS,
  all,
  any,
  atMost,
  below,
  type Condition,
  equal,
  type Filling,
  NEVER,
  not,
  oneOf,
  sameName,
  sumOf,
  UNKNOWN,
} from './conditions.js';
import { readOf, typeOf, writtenNames } from './expression-types.js';

/**
 * What `expression` is in a condition, or what it has at `fields`; undefined when that is not known,
 * as for an item of a list: each item can be another one.
 */
export function fillingOf(
  expression: Expression | undefined,
  fields: readonly string[] = [],
  constants: ReadonlySet<VariableDeclaration> = new Set()
): Filling | undefined {
  if (!expression) return undefined;
  if (isParameterReference(expression)) {
    return sameName([expression.parameter?.$refText, ...fields].join('.'));
  }
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    return constant && !constants.has(constant)
      ? fillingOf(constant.value, fields, new Set([...constants, constant]))
      : undefined;
  }
  if (isSystemPropertyReference(expression) || isPropertyChainReference(expression)) {
    const read = readOf(expression);
    if (read) {
      return read.parameter
        ? sameName([read.parameter.name, ...read.fields, ...fields].join('.'))
        : undefined;
    }
    const isParameter =
      isPropertyChainReference(expression) &&
      expression.scope === 'operationdata' &&
      expression.properties.length === 1;
    const name = isParameter ? expression.properties[0] : expression.$cstNode?.text;
    return name === undefined ? undefined : sameName([name, ...fields].join('.'));
  }
  const [field, ...rest] = fields;
  if (field !== undefined) {
    if (!isObjectLiteral(expression)) return undefined;
    const value = expression.properties.find(({ key }) => key === field)?.value;
    return fillingOf(value, rest, constants);
  }
  const type = typeOf(expression);
  if (type.kind !== 'literal') return undefined;
  if (typeof type.value !== 'number') return { value: type.value };
  const sum = sumOf(type.value);
  return sum && { sum };
}

/** `===`, as the engine compares: a text is never a number */
function same(left: Filling | undefined, right: Filling | undefined): Condition {
  if (!left || !right) return UNKNOWN;
  if ('sum' in left && 'sum' in right) return equal(left.sum, right.sum);
  if ('value' in left && 'value' in right) return left.value === right.value ? ALWAYS : NEVER;
  const [value, { sum }] =
    'value' in left && 'sum' in right
      ? [left.value, right]
      : 'value' in right && 'sum' in left
        ? [right.value, left]
        : [undefined, {}];
  const [name] = sum?.names.keys() ?? [];
  return value === undefined ? UNKNOWN : name === undefined ? NEVER : oneOf(name, [value]);
}

/** When `expression` counts as true */
export function conditionOf(expression: Expression | undefined): Condition {
  switch (expression?.$type) {
    case 'UnaryExpression':
      return expression.op === '!' ? not(conditionOf(expression.operand)) : UNKNOWN;
    case 'BinaryExpression': {
      const { op, left, right } = expression;
      if (op === '&&') return all(conditionOf(left), conditionOf(right));
      if (op === '||') return any(conditionOf(left), conditionOf(right));
      const [a, b] = [fillingOf(left), fillingOf(right)];
      if (op === '==') return same(a, b);
      if (op === '!=') return not(same(a, b));
      const [x, y] = [a, b].map(side => (side && 'sum' in side ? side.sum : undefined));
      if (op === '<') return below(x, y);
      if (op === '<=') return atMost(x, y);
      if (op === '>') return below(y, x);
      return op === '>=' ? atMost(y, x) : UNKNOWN;
    }
    default: {
      const filling = fillingOf(expression);
      if (!filling) return UNKNOWN;
      if ('value' in filling) return filling.value ? ALWAYS : NEVER;
      const [name] = filling.sum.names.keys();
      const isZero = equal(filling.sum, sumOf(0));
      return not(name === undefined ? isZero : any(oneOf(name, [false, '']), isZero));
    }
  }
}

/** When `node` is reached, by the `if`s around it */
export function conditionsAround(node: AstNode): Condition {
  const found: Condition[] = [];
  for (let at: AstNode = node; at.$container; at = at.$container) {
    const container = at.$container;
    if (!isIfStatement(container) || at.$containerProperty === 'condition') continue;
    const condition = conditionOf(container.condition);
    found.push(at.$containerProperty === 'thenOps' ? condition : not(condition));
  }
  return found.length === 0 ? ALWAYS : all(...found);
}

/** The names of `action` that get another value in it: a condition on them says nothing certain */
export const changedNames = (action: ActionDefinition): ReadonlySet<string> =>
  new Set(
    AstUtils.streamAllContents(action)
      .filter(isOperationCall)
      .flatMap(call => [
        ...writtenNames(call).map(name => name.split('.')[0]),
        ...(getOperationSignature(getOperationCallName(call), call)?.outputs ?? []).map(
          ({ name }) => name
        ),
      ])
  );
