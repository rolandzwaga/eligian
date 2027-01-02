/** What a `tween` refuses in its `from` and `to`, found at the field it is about (spec 070). */
import { findTweenProblems } from 'eligius/metadata';
import type { AstNode } from 'langium';
import {
  type Expression,
  isArrayLiteral,
  isForStatement,
  isIfStatement,
  isInlineEndableAction,
  isNullLiteral,
  isObjectLiteral,
  isTimelineLifecycle,
  isUnaryExpression,
  isVariableReference,
  isWithStatement,
  type OperationCall,
  type VariableDeclaration,
} from '../generated/ast.js';
import { isOpenEvent } from '../utils/time-constants.js';
import { typeOf } from './expression-types.js';
import type { Place } from './misfits.js';
import { fixedValues } from './types.js';

/** In the place of what is only known while playing: Eligius passes over a property chain */
const UNKNOWN = '$operationdata.unknown';

/** The value as Eligius will see it, as far as it is written */
function writtenValue(
  expression: Expression,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): unknown {
  const of = (part: Expression) => writtenValue(part, constants);
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    return constant && !constants.has(constant)
      ? writtenValue(constant.value, new Set([...constants, constant]))
      : UNKNOWN;
  }
  if (isArrayLiteral(expression)) return expression.elements.map(of);
  if (isObjectLiteral(expression)) {
    return Object.fromEntries(expression.properties.map(({ key, value }) => [key, of(value)]));
  }
  if (isNullLiteral(expression)) return null;
  if (isUnaryExpression(expression) && expression.op === '-') {
    const value = of(expression.operand);
    return typeof value === 'number' ? -value : UNKNOWN;
  }
  const values = fixedValues(typeOf(expression));
  return values?.length === 1 ? values[0] : UNKNOWN;
}

/** The steps of a path of Eligius: `to.keyframes['50%'][1]` is `to`, `keyframes`, `50%`, `1` */
const stepsOf = (path: string): readonly (string | number)[] =>
  [...path.matchAll(/\['((?:\\'|[^'])*)'\]|\[(\d+)\]|([^.[\]]+)/g)].map(([, key, index, name]) =>
    index === undefined ? (name ?? key.replace(/\\'/g, "'")) : Number(index)
  );

/** Where the steps end in `expression`; undefined when a constant is in between */
function placeOf(
  expression: Expression,
  [step, ...rest]: readonly (string | number)[],
  found?: Place
): Place | undefined {
  if (step === undefined) return found;
  if (typeof step === 'number') {
    const item = isArrayLiteral(expression) ? expression.elements[step] : undefined;
    return item && placeOf(item, rest, { node: item });
  }
  const field = isObjectLiteral(expression)
    ? expression.properties.find(({ key }) => key === step)
    : undefined;
  return field && placeOf(field.value, rest, { node: field, property: 'key' });
}

export interface TweenProblem {
  /** `.onComplete`, `.keyframes[1].id` */
  readonly path: string;
  readonly message: string;
  /** Undefined for the value itself */
  readonly place?: Place;
}

/**
 * The problems of the value of `side`. `hasTo`: whether the same tween has a `to` too, where its
 * timing then belongs. `endless`: its event has no end, so the tween has to say how long it takes.
 */
export function tweenProblems(
  side: 'from' | 'to',
  value: Expression,
  hasTo = false,
  endless = false
): readonly TweenProblem[] {
  const written = writtenValue(value);
  const data = { [side]: written, ...(side === 'from' && hasTo && { to: {} }) };
  const options = {
    needsDuration: endless && (side === 'to' || !hasTo),
    isUnknown: (each: unknown) => each === UNKNOWN || each === null,
  };
  return findTweenProblems(data, options).map(({ path, message }) => ({
    path: path.slice(side.length),
    message,
    place: placeOf(value, stepsOf(path).slice(1)),
  }));
}

/** Whether `call` stands in the start of an event without an end, or in `on enter` */
export function isEndless(call: OperationCall): boolean {
  let owner: AstNode | undefined = call.$container;
  while (isIfStatement(owner) || isForStatement(owner) || isWithStatement(owner)) {
    owner = owner.$container;
  }
  if (isTimelineLifecycle(owner)) return true;
  return isOpenEvent(isInlineEndableAction(owner) ? owner.$container : owner);
}

/** Whether the call of a `tween` gives it a `to` */
export const givesTo = ({ args }: OperationCall, index: number): boolean =>
  args[index] !== undefined && !isNullLiteral(args[index]);
