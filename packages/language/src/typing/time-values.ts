/**
 * A time with a unit as a value (spec 071): `500ms` is 500 where milliseconds are asked for, and 0.5
 * where seconds are. What asks for it is the operation or controller that gets it in the end.
 */
import {
  type Expression,
  isBinaryExpression,
  isUnaryExpression,
  type Parameter,
} from '../generated/ast.js';
import { isTimeExpression, secondsOfExpression } from '../utils/time-constants.js';
import { conditionsAround } from './branch-conditions.js';
import { all, canHold } from './conditions.js';
import { askedAt, type ParameterUse, usesOfParameter } from './parameter-uses.js';
import { members, type Type } from './types.js';

export type TimeUnit = 'milliseconds' | 'seconds';

/** The unit of the time that `type` is; undefined when it is no time */
export function unitOf(type: Type): TimeUnit | undefined {
  const units = members(type).map(each => (each.kind === 'base' ? each.number?.unit : undefined));
  return units.find((unit): unit is TimeUnit => unit === 'milliseconds' || unit === 'seconds');
}

/** The number that `expression` is in `unit`; undefined when it is no time, or has no value */
function numberIn(expression: Expression, unit: TimeUnit): number | undefined {
  if (!isTimeExpression(expression)) return undefined;
  const { seconds } = secondsOfExpression(expression);
  // 1.1 * 1000 is 1100.0000000000002
  return seconds === undefined || unit === 'seconds'
    ? seconds
    : Number((seconds * 1000).toPrecision(12));
}

/** The number that `expression` is where `type` is asked for */
export function timeAs(expression: Expression, type: Type): number | undefined {
  const unit = unitOf(type);
  return unit && numberIn(expression, unit);
}

/** Two uses that can both happen, of which one asks for milliseconds and the other for seconds */
function conflictIn(
  uses: readonly ParameterUse[]
): readonly [ParameterUse, ParameterUse] | undefined {
  const inUnit = (unit: TimeUnit) => uses.filter(({ type }) => unitOf(type) === unit);
  return inUnit('milliseconds')
    .flatMap(ms => inUnit('seconds').map(s => [ms, s] as const))
    .find(([ms, s]) => canHold(all(ms.when, s.when)) !== 'impossible');
}

const conflictMessage = ([ms, s]: readonly [ParameterUse, ParameterUse]): string =>
  `'${ms.receiver}' takes it as milliseconds ('${ms.input}') and '${s.receiver}' as seconds ('${s.input}')`;

/** Why no number is right for every use of `parameter`; undefined when there is one */
export function unitConflict(parameter: Parameter): string | undefined {
  const conflict = conflictIn(usesOfParameter(parameter));
  return (
    conflict &&
    `Parameter '${parameter.name}' has two units: ${conflictMessage(conflict)}. Give each its own parameter`
  );
}

/** The whole of the arithmetic that `expression` is a part of */
export function wholeOf(expression: Expression): Expression {
  const { $container: container } = expression;
  return isBinaryExpression(container) || isUnaryExpression(container)
    ? wholeOf(container)
    : expression;
}

export type TimeArgument =
  | { readonly value: number; readonly error?: undefined }
  /** `error`: why it has no value, when something does ask for a time */
  | { readonly value?: undefined; readonly error?: string };

/** The number that a time with a unit, or a part of it, is as the argument that it stands in. */
export function timeArgument(part: Expression): TimeArgument {
  const expression = wholeOf(part);
  const around = conditionsAround(expression);
  const uses = askedAt(expression).filter(({ when }) => canHold(when, around) !== 'impossible');
  const conflict = conflictIn(uses);
  if (conflict) return { error: `This time has two units: ${conflictMessage(conflict)}` };
  const unit = uses.map(({ type }) => unitOf(type)).find(each => each !== undefined);
  if (!unit) return {};
  const { error } = secondsOfExpression(expression);
  const value = numberIn(expression, unit);
  return value === undefined ? { error } : { value };
}
