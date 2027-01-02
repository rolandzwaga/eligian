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
  type Expression,
  type ForStatement,
  type IfStatement,
  isBreakStatement,
  isContinueStatement,
  isForStatement,
  isIfStatement,
  isInlineEndableAction,
  isNullLiteral,
  isOperationCall,
  isSequenceBlock,
  isStaggerBlock,
  isWithStatement,
  type OperationCall,
  type OperationStatement,
  type SequenceItem,
  type Timeline,
  type TimelineEvent,
} from '../generated/ast.js';
import { isTimeExpression } from '../utils/time-constants.js';
import { ALWAYS, type Condition } from './conditions.js';
import { itemsOf, typeOf } from './expression-types.js';
import { EVENT, type Scope, scopeOf, stepsOf, waysOf, writtenAt } from './follow.js';
import { calledAction } from './parameter-uses.js';
import { parameterTypes, receiverOf } from './signature-types.js';
import { type TimeUnit, timeAs, unitOf } from './time-values.js';
import { ANY, fieldOf, type Type } from './types.js';

interface Time {
  readonly seconds: number;
  /** `500ms` as it is written, `500 ms` for a number */
  readonly text: string;
  readonly unit: TimeUnit;
  /** The value, when it is written in the event itself */
  readonly node?: Expression;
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
    unit,
    text: unit === 'milliseconds' && !isTime ? `${value} ms` : formatSeconds(seconds),
    ...(written.scope === EVENT && { node: written.expression }),
  };
}

interface LongStep {
  readonly node: AstNode;
  readonly message: string;
}

/** An event, or an item of a `sequence` */
export type EventNode = TimelineEvent | SequenceItem;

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
  /** Is told of each time that counts, and how many seconds come before it */
  readonly onTime?: (time: Time, before: number) => void;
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
  for (const time of [delay, duration]) if (time) place.onTime?.(time, total - time.seconds);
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
    return stepsResult(stepsOf(action), started, {
      ...here,
      scope: scopeOf(action, call, here.scope),
    });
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
    here.onTime?.(time, started + seconds);
    seconds += time.seconds;
    const total = started + seconds;
    const tooLong = isLonger(total, here.length);
    const found = tooLong && longStep(time, total, 'the steps before it', systemName, here);
    if (found) return found;
  }
  return { seconds };
}

/** The shortest of the ways that can be taken */
function ifResult(statement: IfStatement, started: number, place: Place): Result {
  const ways = waysOf(statement, place.scope, place.facts).map(({ steps, facts }) =>
    stepsResult(steps, started, { ...place, facts })
  );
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

/** What an event, an item of a `sequence` or one item of a `stagger` does when it starts */
interface Run {
  readonly event: EventNode;
  /** In seconds; undefined for an open range, and for what is not known */
  readonly length: number | undefined;
  readonly follow: (length: number, onTime?: Place['onTime']) => Result;
}

function runsOf(timeline: Timeline): readonly Run[] {
  const { events, sequenceItems } = resolveTimelineTimes(timeline);
  const run = (
    event: EventNode,
    span: { readonly start: number; readonly end?: number } | undefined,
    follow: (place: Place) => Result
  ): Run => ({
    event,
    length: span?.end === undefined ? undefined : span.end - span.start,
    follow: (length, onTime) => follow({ scope: EVENT, length, facts: ALWAYS, onTime }),
  });
  return [...events].flatMap(([event, spans]): readonly Run[] => {
    if (isSequenceBlock(event)) {
      return event.items.map(item => {
        const own = item.actionCall ? [item.actionCall] : item.startOps;
        return run(item, sequenceItems.get(item), place =>
          stepsResult([...event.prelude, ...own], 0, place)
        );
      });
    }
    const [span] = spans;
    if (!isStaggerBlock(event)) {
      const { action } = event;
      const steps = isInlineEndableAction(action) ? action.startOperations : [action];
      return [run(event, span, place => stepsResult(steps, 0, place))];
    }
    const { actionCall: call } = event;
    const action = call && calledAction(call);
    if (!call || !action) return [run(event, span, place => stepsResult(event.startOps, 0, place))];
    return itemsOf(event.items).map(({ value }) =>
      run(event, span, place =>
        stepsResult(stepsOf(action), 0, {
          ...place,
          call,
          scope: scopeOf(action, call, EVENT, value),
        })
      )
    );
  });
}

export interface LongEvent extends LongStep {
  readonly event: EventNode;
}

/** The first step of each event of `timeline` that goes on after the event */
export function stepsTooLong(timeline: Timeline): readonly LongEvent[] {
  const found = new Map<EventNode, LongEvent>();
  for (const { event, length, follow } of runsOf(timeline)) {
    if (length === undefined || length <= 0 || found.has(event)) continue;
    const { tooLong } = follow(length);
    if (tooLong) found.set(event, { ...tooLong, event });
  }
  return [...found.values()];
}

/**
 * How many seconds the steps of each event hold it up, at least: for each item of a `stagger`, and
 * otherwise once. A `tween` holds nothing up, and ends with its event.
 */
export function busySeconds(timeline: Timeline): ReadonlyMap<EventNode, readonly number[]> {
  const busy = new Map<EventNode, readonly number[]>();
  for (const { event, follow } of runsOf(timeline)) {
    busy.set(event, [...(busy.get(event) ?? []), secondsOf(follow(Number.POSITIVE_INFINITY))]);
  }
  return busy;
}

/** How long `event` has to be for all of its steps, in seconds: whichever way its `if`s go */
export const neededSeconds = (timeline: Timeline, event: EventNode): number =>
  Math.max(
    0,
    ...timesIn(timeline, event)
      .flat()
      .map(({ time, before }) => before + time.seconds)
  );

/** The times that count in each run of `event` */
const timesIn = (timeline: Timeline, event?: EventNode) =>
  runsOf(timeline)
    .filter(run => !event || run.event === event)
    .map(({ length, follow }) => {
      const times: { readonly time: Time; readonly before: number; readonly length?: number }[] =
        [];
      follow(Number.POSITIVE_INFINITY, (time, before) => times.push({ time, before, length }));
      return times;
    });

export interface Room {
  readonly unit: TimeUnit;
  /** The longest time that fits in the event here, in seconds */
  readonly seconds: number;
}

/**
 * The room that the event has for the time that is written at `value`, after the steps before it.
 * Undefined when it counts for nothing, or more than once in the same event.
 */
export function roomFor(timeline: Timeline, value: Expression): Room | undefined {
  const runs = timesIn(timeline)
    .map(times => times.filter(({ time }) => time.node === value))
    .filter(times => times.length > 0);
  const rooms = runs.map(([{ time, before, length }, ...more]) =>
    more.length > 0 || length === undefined
      ? undefined
      : { unit: time.unit, seconds: length - before }
  );
  return rooms.reduce(
    (least, room) => (least && room && room.seconds < least.seconds ? room : room && least),
    rooms[0]
  );
}
