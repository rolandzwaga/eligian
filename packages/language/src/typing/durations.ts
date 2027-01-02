/**
 * How long the steps of an event take, against how long the event is (spec 071):
 * `at 1s..2s [ wait(600) selectElement("#a") animate({ opacity: 1 }, 600) ] [ ]` goes on after 2s.
 * Each event is followed from its first step, into the actions that it calls and with what it gives
 * them, so every number that is written in the program is known there.
 */
import { type AstNode, AstUtils } from 'langium';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import {
  type ActionDefinition,
  type Expression,
  type ForStatement,
  type IfStatement,
  isBreakStatement,
  isContinueStatement,
  isEndableActionDefinition,
  isForStatement,
  isIfStatement,
  isInlineEndableAction,
  isNullLiteral,
  isObjectLiteral,
  isOperationCall,
  isParameterReference,
  isPropertyChainReference,
  isSequenceBlock,
  isStaggerBlock,
  isVariableDeclaration,
  isVariableReference,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type Timeline,
  type VariableDeclaration,
} from '../generated/ast.js';
import { isTimeExpression } from '../utils/time-constants.js';
import { changedNames, conditionOf, fillingOf } from './branch-conditions.js';
import {
  ALWAYS,
  all,
  type Condition,
  canHold,
  type Filling,
  fillIn,
  not,
  sameName,
} from './conditions.js';
import { itemsOf, typeOf } from './expression-types.js';
import { calledAction, implicitArguments } from './parameter-uses.js';
import { parameterTypes, receiverOf } from './signature-types.js';
import { timeAs, unitOf } from './time-values.js';
import { ANY, fieldOf, type Type } from './types.js';

/** An expression, and the event or action that it is written in */
interface Written {
  readonly expression: Expression;
  readonly scope: Scope;
}

/** What is known inside an action that is called, or in the event itself */
interface Scope {
  readonly given: ReadonlyMap<string, Written>;
  /** The names that the action itself gives another value */
  readonly changed: ReadonlySet<string>;
  /** The actions that are being followed, the last one around this */
  readonly actions: readonly ActionDefinition[];
}

const EVENT: Scope = { given: new Map(), changed: new Set(), actions: [] };

/** Where `expression` was written, or what it has at `fields`; undefined when that is not known */
function writtenAt(
  expression: Expression,
  scope: Scope,
  fields: readonly string[] = [],
  constants: ReadonlySet<VariableDeclaration> = new Set()
): Written | undefined {
  const given = ([name, ...inner]: readonly string[]) => {
    const argument = scope.changed.has(name) ? undefined : scope.given.get(name);
    return argument && writtenAt(argument.expression, argument.scope, [...inner, ...fields]);
  };
  if (isParameterReference(expression)) return given([expression.parameter?.$refText ?? '']);
  if (isPropertyChainReference(expression)) {
    return expression.scope === 'operationdata' ? given(expression.properties) : undefined;
  }
  const [field, ...rest] = fields;
  if (field === undefined) return { expression, scope };
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    return isVariableDeclaration(constant) && !constants.has(constant)
      ? writtenAt(constant.value, scope, fields, new Set([...constants, constant]))
      : undefined;
  }
  const property = isObjectLiteral(expression)
    ? expression.properties.find(({ key }) => key === field)
    : undefined;
  return property && writtenAt(property.value, scope, rest, constants);
}

interface Time {
  readonly seconds: number;
  /** `500ms` as it is written, `500 ms` for a number */
  readonly text: string;
  /** The value, when it is written in the event itself */
  readonly node?: AstNode;
}

/** The time that `expression` is as a `type`, when it is written in the program */
function timeOf(
  expression: Expression | undefined,
  type: Type,
  scope: Scope,
  fields?: readonly string[]
): Time | undefined {
  const unit = unitOf(type);
  const written = expression && unit && writtenAt(expression, scope, fields);
  if (!written) return undefined;
  const isTime = isTimeExpression(written.expression);
  const known = isTime ? undefined : typeOf(written.expression);
  const value = isTime
    ? timeAs(written.expression, type)
    : known?.kind === 'literal' && typeof known.value === 'number'
      ? known.value
      : undefined;
  if (value === undefined) return undefined;
  const seconds = unit === 'milliseconds' ? value / 1000 : value;
  return {
    seconds,
    text: unit === 'milliseconds' && !isTime ? `${value} ms` : formatSeconds(seconds),
    ...(written.scope === EVENT && { node: written.expression }),
  };
}

/** The condition of an `if` in `scope`, about what is written there and about `$globaldata` */
const conditionIn = (condition: Expression, scope: Scope): Condition =>
  fillIn(conditionOf(condition), (name): Filling | undefined => {
    if (name.startsWith('$globaldata.')) return sameName(name);
    const [parameter, ...fields] = name.split('.');
    const argument = scope.changed.has(parameter) ? undefined : scope.given.get(parameter);
    const written = argument && writtenAt(argument.expression, argument.scope, fields);
    const filling = written && fillingOf(written.expression);
    const isOpen = filling && 'sum' in filling && filling.sum.names.size > 0;
    return isOpen ? undefined : filling;
  });

export interface LongStep {
  readonly node: AstNode;
  readonly message: string;
}

/** How long the steps take at least, in seconds, or the first one that goes on for too long */
type Result =
  { readonly seconds: number; readonly tooLong?: undefined } | { readonly tooLong: LongStep };

interface Place {
  readonly scope: Scope;
  /** The length of the event, in seconds */
  readonly length: number;
  /** Where to report what is written in an action: the call in the event */
  readonly call?: AstNode;
  /** The conditions of the `if`s on the way */
  readonly facts: Condition;
}

/** What counts in seconds can be a little off: 0.1 + 0.2 */
const isLonger = (seconds: number, length: number): boolean => seconds > length + 1e-9;

/** A browser counts in 32 bits: a longer time is over at once */
const LONGEST_SECONDS = (2 ** 31 - 1) / 1000;
const isOverAtOnce = (seconds: number): boolean => seconds <= 0 || seconds > LONGEST_SECONDS;

function longStep(time: Time, total: number, before: string, receiver: string, place: Place) {
  const { length, scope, call } = place;
  const node = time.node ?? call;
  if (!node) return undefined;
  const [action] = scope.actions.slice(-1);
  const owner = `'${receiver}'${action ? ` in '${action.name}'` : ''}`;
  const sum = isLonger(total, time.seconds)
    ? ` makes ${formatSeconds(total)} with ${before}, which`
    : '';
  const end = receiver === 'tween' ? ', and is cut off' : '';
  const message = `${time.text}${sum} is longer than this event (${formatSeconds(length)}); ${owner} uses it as its duration${end}`;
  return { tooLong: { node, message } };
}

/** A `tween` holds nothing up, and starts to count when its event starts */
function tweenResult(call: OperationCall, types: readonly Type[], place: Place): Result {
  const receiver = receiverOf(call);
  const at = (name: string) =>
    receiver?.signature.parameters.findIndex(each => each.name === name) ?? -1;
  const given = (index: number) => call.args[index] && !isNullLiteral(call.args[index]);
  const index = given(at('to')) ? at('to') : at('from');
  const part = (name: string) => {
    const field = fieldOf(types[index] ?? ANY, name);
    return field.found ? timeOf(call.args[index], field.type, place.scope, [name]) : undefined;
  };
  const [delay, duration] = [part('delay'), part('duration')];
  const last = duration ?? delay;
  const total = (delay?.seconds ?? 0) + (duration?.seconds ?? 0);
  const isTooLong = last && isLonger(total, place.length);
  return (
    (isTooLong && longStep(last, total, 'its delay', 'tween', place)) || {
      seconds: 0,
    }
  );
}

function callResult(call: OperationCall, started: number, place: Place): Result {
  const here = place.scope === EVENT ? { ...place, call } : place;
  const action = calledAction(call);
  if (action) {
    if (place.scope.actions.includes(action)) return { seconds: 0 };
    return stepsResult(stepsOf(action), started, { ...here, scope: scopeOf(action, call, here) });
  }
  const receiver = receiverOf(call);
  if (!receiver || receiver.from > 0) return { seconds: 0 };
  const types = parameterTypes(receiver.signature);
  const { systemName } = receiver.signature;
  if (systemName === 'tween') return tweenResult(call, types, here);
  let seconds = 0;
  for (const [index, type] of types.entries()) {
    const time =
      unitOf(type) === 'milliseconds' ? timeOf(call.args[index], type, here.scope) : undefined;
    if (!time || isOverAtOnce(time.seconds)) continue;
    seconds += time.seconds;
    const total = started + seconds;
    const tooLong = isLonger(total, here.length);
    const found = tooLong && longStep(time, total, 'the steps before it', systemName, here);
    if (found) return found;
  }
  return { seconds };
}

const stepsOf = (action: ActionDefinition): readonly OperationStatement[] =>
  isEndableActionDefinition(action) ? action.startOperations : action.operations;

/** `item`: what a `stagger` gives the first parameter */
function scopeOf(
  action: ActionDefinition,
  call: OperationCall,
  { scope }: Place,
  item?: Expression
): Scope {
  const implicit = implicitArguments(call);
  const given = action.parameters.flatMap(({ name }, index) => {
    const expression = index < implicit ? item : call.args[index - implicit];
    return expression ? [[name, { expression, scope }] as const] : [];
  });
  return {
    given: new Map(given),
    changed: changedNames(action),
    actions: [...scope.actions, action],
  };
}

/** The shortest of the ways that can be taken */
function ifResult(statement: IfStatement, started: number, place: Place): Result {
  const condition = conditionIn(statement.condition, place.scope);
  const ways = [
    { steps: statement.thenOps, facts: all(place.facts, condition) },
    { steps: statement.elseOps, facts: all(place.facts, not(condition)) },
  ]
    .filter(({ facts }) => canHold(facts) !== 'impossible')
    .map(({ steps, facts }) => stepsResult(steps, started, { ...place, facts }));
  const tooLong = ways.find(way => way.tooLong);
  return tooLong ?? { seconds: ways.length > 0 ? Math.min(...ways.map(secondsOf)) : 0 };
}

const secondsOf = (result: Result): number => (result.tooLong ? 0 : result.seconds);

/** Counts only for a list that is written in the program, and that the loop goes through whole */
function forResult(statement: ForStatement, started: number, place: Place): Result {
  const isWhole = !AstUtils.streamAllContents(statement).some(
    node => isBreakStatement(node) || isContinueStatement(node)
  );
  const list = writtenAt(statement.collection, place.scope);
  const length = list && isWhole ? itemsOf(list.expression).length : 0;
  let seconds = 0;
  for (let index = 0; index < Math.max(length, 1); index++) {
    const once = stepsResult(statement.body, started + seconds, place);
    if (once.tooLong) return once;
    if (once.seconds === 0 || length === 0) break;
    seconds += once.seconds;
  }
  return { seconds };
}

function stepsResult(steps: readonly OperationStatement[], started: number, place: Place): Result {
  let seconds = 0;
  for (const step of steps) {
    const result = isOperationCall(step)
      ? callResult(step, started + seconds, place)
      : isIfStatement(step)
        ? ifResult(step, started + seconds, place)
        : isForStatement(step)
          ? forResult(step, started + seconds, place)
          : isWithStatement(step)
            ? stepsResult(step.body, started + seconds, place)
            : { seconds: 0 };
    if (result.tooLong) return result;
    seconds += result.seconds;
  }
  return { seconds };
}

/** The first step of each event of `timeline` that goes on after the event */
export function stepsTooLong(timeline: Timeline): readonly LongStep[] {
  const { events, sequenceItems } = resolveTimelineTimes(timeline);
  const inEvent = (
    length: number | undefined,
    follow: (place: Place) => Result
  ): readonly LongStep[] => {
    if (length === undefined || length <= 0) return [];
    const { tooLong } = follow({ scope: EVENT, length, facts: ALWAYS });
    return tooLong ? [tooLong] : [];
  };
  return [...events].flatMap(([event, spans]) => {
    if (isSequenceBlock(event)) {
      return event.items.flatMap(item => {
        const span = sequenceItems.get(item);
        const own = item.actionCall ? [item.actionCall] : item.startOps;
        return inEvent(span && span.end - span.start, place =>
          stepsResult([...event.prelude, ...own], 0, place)
        );
      });
    }
    const [span] = spans;
    const length = span?.end === undefined ? undefined : span.end - span.start;
    if (!isStaggerBlock(event)) {
      const { action } = event;
      const steps = isInlineEndableAction(action) ? action.startOperations : [action];
      return inEvent(length, place => stepsResult(steps, 0, place));
    }
    const { actionCall: call } = event;
    const action = call && calledAction(call);
    if (!call || !action) return inEvent(length, place => stepsResult(event.startOps, 0, place));
    const found = itemsOf(event.items).flatMap(({ value }) =>
      inEvent(length, place =>
        stepsResult(stepsOf(action), 0, {
          ...place,
          call,
          scope: scopeOf(action, call, place, value),
        })
      )
    );
    return found.slice(0, 1);
  });
}
