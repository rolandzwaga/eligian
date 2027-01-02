/**
 * Time constants and event time references (audit feature idea #10), shared
 * by the compiler, the IDE's time resolver and the validators so they all
 * agree on what `@beat` and `intro.end` mean.
 *
 *   const beat = 7s
 *   const outro = @beat * 2 + 500ms
 *   at 15s for @beat as editBeat [ ... ]
 *   stagger 200ms ["#a", "#b"] at editBeat.end with reveal() for 1.5s
 */
import { type AstNode, GrammarUtils } from 'langium';
import {
  type BinaryTimeExpression,
  type EventTimeReference,
  type Expression,
  isBinaryExpression,
  isMarkDeclaration,
  isNumberLiteral,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  isTimelineEvent,
  isTimeValue,
  isUnaryExpression,
  isVariableDeclaration,
  isVariableReference,
  type LabeledEvent,
  type MarkDeclaration,
  type SequenceItem,
  type TimeExpression,
  type Timeline,
  type TimelineEvent,
  type TimeRange,
  type VariableDeclaration,
  type VariableReference,
} from '../generated/ast.js';
import { convertTimeToSeconds, timeArithmetic } from './time-units.js';

/** A time constant's value in seconds, or why it is not one. */
export type TimeConstantValue =
  | { readonly seconds: number; readonly error?: undefined }
  | { readonly seconds?: undefined; readonly error: string };

const notATime = (name: string) =>
  `'@${name}' cannot be used as a time: its value must be a time (7s), a number (seconds) or arithmetic on them`;

/**
 * The value in seconds of the constant `reference` points to. A unitless
 * number counts as seconds, as in every time position.
 */
export function timeConstantValue(reference: VariableReference): TimeConstantValue {
  const declaration = reference.variable?.ref;
  const name = reference.variable?.$refText ?? '?';
  if (!isVariableDeclaration(declaration)) {
    return { error: notATime(name) };
  }
  return evaluateDeclaration(declaration, new Set());
}

function evaluateDeclaration(
  declaration: VariableDeclaration,
  visiting: Set<VariableDeclaration>
): TimeConstantValue {
  if (visiting.has(declaration)) {
    return { error: `'@${declaration.name}' refers to itself through other constants` };
  }
  visiting.add(declaration);
  try {
    return evaluate(declaration.value, declaration.name, visiting);
  } finally {
    visiting.delete(declaration);
  }
}

function evaluate(
  expr: Expression | undefined,
  name: string,
  visiting: Set<VariableDeclaration>
): TimeConstantValue {
  if (isTimeValue(expr)) return { seconds: convertTimeToSeconds(expr.value, expr.unit) };
  if (isNumberLiteral(expr)) return { seconds: expr.value };
  if (isUnaryExpression(expr) && expr.op === '-') {
    const operand = evaluate(expr.operand, name, visiting);
    return operand.error === undefined ? { seconds: -operand.seconds } : operand;
  }
  if (isBinaryExpression(expr) && ['+', '-', '*', '/'].includes(expr.op)) {
    const left = evaluate(expr.left, name, visiting);
    if (left.error !== undefined) return left;
    const right = evaluate(expr.right, name, visiting);
    if (right.error !== undefined) return right;
    const seconds = timeArithmetic(expr.op, left.seconds, right.seconds);
    return seconds === undefined ? { error: `'@${name}' divides a time by zero` } : { seconds };
  }
  if (isVariableReference(expr)) {
    const declaration = expr.variable?.ref;
    return isVariableDeclaration(declaration)
      ? evaluateDeclaration(declaration, visiting)
      : { error: notATime(expr.variable?.$refText ?? name) };
  }
  return { error: notATime(name) };
}

/**
 * Whether the constant holds a time value (`7s`), directly or through the
 * constants it refers to. Such a constant only has a meaning where a time is asked for.
 */
export function isTimeConstant(
  declaration: VariableDeclaration,
  visiting: Set<VariableDeclaration> = new Set()
): boolean {
  if (visiting.has(declaration)) return false;
  visiting.add(declaration);
  return isTimeExpression(declaration.value, visiting);
}

/** Whether `expr` is a time with a unit: `500ms`, `@beat * 2` */
export function isTimeExpression(
  expr: Expression | undefined,
  visiting: Set<VariableDeclaration> = new Set()
): boolean {
  const involves = (part: Expression | undefined) => isTimeExpression(part, visiting);
  if (isTimeValue(expr)) return true;
  if (isUnaryExpression(expr)) return involves(expr.operand);
  if (isBinaryExpression(expr)) return involves(expr.left) || involves(expr.right);
  if (isVariableReference(expr)) {
    const target = expr.variable?.ref;
    return isVariableDeclaration(target) && isTimeConstant(target, visiting);
  }
  return false;
}

/** The seconds that a time expression outside a time position is, as `@beat / 2` in an argument */
export const secondsOfExpression = (expr: Expression): TimeConstantValue =>
  evaluate(expr, expr.$cstNode?.text.replace(/^@/, '') ?? '?', new Set());

const WHERE_A_TIME_CAN_BE =
  'in times (at, for, sequence, stagger, duration) and as an argument that is a time, such as the duration of animate';

/** Message for a time constant used where it has no meaning (the text of an element, ...). */
export const timeConstantMisuseMessage = (name: string): string =>
  `'@${name}' is a time constant: it can only be used ${WHERE_A_TIME_CAN_BE}`;

/** Message for a time value (`7s`) where no time is asked for. */
export const TIME_VALUE_PLACEMENT_MESSAGE = `A time like 7s can only be the value of a program-level const (const beat = 7s), or be used ${WHERE_A_TIME_CAN_BE}`;

/** The edges an event time reference may name. */
export type EventEdge = 'start' | 'end';

export const isEventEdge = (edge: string | undefined): edge is EventEdge =>
  edge === 'start' || edge === 'end';

/**
 * The edge a reference names: `intro` is `intro.start`, and a mark is one
 * moment without edges (`vscode.start` is undefined, like `intro.middle`).
 */
export function referencedEdge(reference: EventTimeReference): EventEdge | undefined {
  if (reference.edge === undefined) return 'start';
  return isEventEdge(reference.edge) && !isMarkDeclaration(reference.event?.ref)
    ? reference.edge
    : undefined;
}

/** Message for `intro.middle`, and for `vscode.start` of a mark. */
export const eventEdgeMessage = (reference: EventTimeReference): string => {
  const name = reference.event?.$refText;
  return isMarkDeclaration(reference.event?.ref)
    ? `'${name}.${reference.edge}': a mark is one moment, write '${name}'`
    : `'${name}.${reference.edge}': an event label has '.start' and '.end'`;
};

/** Message for a reference to the referencing event itself or to a later event. */
export const laterEventMessage = (label: string): string =>
  `'${label}' is not defined before this time: a time can only refer to events and marks earlier in the timeline`;

/**
 * Open ranges: `at 5s.. [ … ] [ … ]`, an `..` without an end. The event is
 * active from its start until the timeline is left (or a seek goes back before
 * its start): no end in the config, not counted in the timeline's duration,
 * and not "the previous event" of a relative time.
 */
export function isOpenTimeRange(range: TimeRange | undefined): boolean {
  if (!range || range.end || range.duration) return false;
  // A range that did not parse as far as its `..` is broken, not open
  return (
    range.$cstNode === undefined ||
    GrammarUtils.findNodeForKeyword(range.$cstNode, '..') !== undefined
  );
}

/** An open `at` range, or a stagger of open items (`stagger … at <anchor>.. [ … ]`). */
export function isOpenEvent(event: AstNode | undefined): boolean {
  if (isTimedEvent(event)) return isOpenTimeRange(event.timeRange);
  if (isStaggerBlock(event)) return event.open;
  return false;
}

/** Message for `keep.end` when `keep` labels an open range. */
export const openRangeEndMessage = (label: string): string =>
  `'${label}' is an open range: it has no end (only '${label}.start')`;

/** The events and marks of `timeline`, in the order they are written. */
export function eventsAndMarks(timeline: Timeline): (TimelineEvent | MarkDeclaration)[] {
  const marks = timeline.marks ?? [];
  if (marks.length === 0) return timeline.events;
  const offset = (node: AstNode) => node.$cstNode?.offset ?? 0;
  return [...timeline.events, ...marks].sort((a, b) => offset(a) - offset(b));
}

/** The event or mark of `timeline` that holds `node`, and the item when that event is a sequence. */
function holderOf(
  node: AstNode,
  timeline: Timeline
): { readonly event: TimelineEvent | MarkDeclaration; readonly item?: SequenceItem } | undefined {
  let item: SequenceItem | undefined;
  let current: AstNode | undefined = node;
  while (current && current.$container !== timeline) {
    if (isSequenceItem(current)) item = current;
    current = current.$container;
  }
  return isTimelineEvent(current) || isMarkDeclaration(current)
    ? { event: current, item }
    : undefined;
}

/** Whether `a` is written after `b`; both are events or marks of one timeline, or items of one sequence. */
function isWrittenAfter(a: AstNode, b: AstNode): boolean {
  if (a.$containerProperty === b.$containerProperty) {
    return (a.$containerIndex ?? 0) > (b.$containerIndex ?? 0);
  }
  return (a.$cstNode?.offset ?? 0) > (b.$cstNode?.offset ?? 0);
}

/**
 * Whether `target` comes before the time `node` in the body of `timeline`: an
 * earlier event or mark, or an earlier item of the same sequence. True when
 * `node` is in neither an event nor a mark: the header, a route and an
 * interaction may refer to any label.
 */
export function isLabelBefore(target: LabeledEvent, node: AstNode, timeline: Timeline): boolean {
  const holder = holderOf(node, timeline);
  if (!holder) return true;
  const targetEvent = isSequenceItem(target) ? target.$container : target;
  if (holder.event !== targetEvent) return isWrittenAfter(holder.event, targetEvent);
  return isSequenceItem(target) && holder.item !== undefined && isWrittenAfter(holder.item, target);
}

/**
 * The names a time can use in `timeline`, in order: `at … as x` events, (idea
 * #11) labeled sequence items, and marks.
 */
export function labeledEvents(timeline: Timeline): LabeledEvent[] {
  const result: LabeledEvent[] = [];
  for (const event of eventsAndMarks(timeline)) {
    if (isSequenceBlock(event)) {
      result.push(...event.items.filter(item => item.name));
    } else if ((isTimedEvent(event) || isMarkDeclaration(event)) && event.name) {
      result.push(event);
    }
  }
  return result;
}

/**
 * Message for a property chain (`$scope.x`) used as a time. Shared by the
 * compiler and the IDE validator so both report the same wording.
 */
export function propertyChainTimeMessage(chain: { scope: string; properties: string[] }): string {
  const name = `$${chain.scope}.${chain.properties.join('.')}`;
  return `Property references are not supported in time expressions: ${name}. Use a literal time (e.g. 2s) or a constant expression.`;
}

/** Whether `node` divides by a zero that is known without the times of labels. */
export const dividesByZero = (node: BinaryTimeExpression): boolean =>
  node.op === '/' && node.right !== undefined && evaluateTime(node.right, undefined).seconds === 0;

/** Message for `2s / 0`. */
export const TIME_DIVISION_BY_ZERO_MESSAGE = 'A time cannot be divided by zero';

/**
 * Start and end (seconds) of the labeled events before a time (`at … as intro`,
 * idea #10); an open range (`at 5s.. as keep`) and a mark have no end.
 */
export type EventLabelTimes = ReadonlyMap<
  LabeledEvent,
  { readonly start: number; readonly end?: number }
>;

/** A time in seconds, or why it has none and which part of it is the reason. */
export type TimeResult =
  | { readonly seconds: number; readonly error?: undefined }
  | { readonly seconds?: undefined; readonly error: string; readonly node: AstNode };

/**
 * The value of a time expression: the one evaluator of the compiler (which makes an error of the
 * reason) and of the editor (for which the time is "not known"). A relative literal (`+2s`) counts
 * from `base`, `intro.end` is looked up in `labels`.
 */
export function evaluateTime(
  expr: TimeExpression,
  base: number | undefined,
  labels: EventLabelTimes = new Map()
): TimeResult {
  switch (expr.$type) {
    case 'TimeLiteral':
      return { seconds: convertTimeToSeconds(expr.value, expr.unit) };
    case 'RelativeTimeLiteral':
      return base === undefined
        ? { error: 'The time that this one is relative to is not known', node: expr }
        : { seconds: base + convertTimeToSeconds(expr.value, expr.unit) };
    case 'VariableReference': {
      const constant = timeConstantValue(expr);
      return constant.error === undefined ? constant : { error: constant.error, node: expr };
    }
    case 'EventTimeReference': {
      const edge = referencedEdge(expr);
      if (!edge) return { error: eventEdgeMessage(expr), node: expr };
      const event = expr.event?.ref;
      const times = event && labels.get(event);
      const label = expr.event?.$refText ?? '?';
      if (!times) return { error: laterEventMessage(label), node: expr };
      const seconds = times[edge];
      return seconds === undefined
        ? { error: openRangeEndMessage(label), node: expr }
        : { seconds };
    }
    case 'BinaryTimeExpression': {
      // A half-typed `2s +` has no right side
      if (!expr.left || !expr.right) return { error: 'This time is not complete', node: expr };
      const left = evaluateTime(expr.left, base, labels);
      if (left.error !== undefined) return left;
      const right = evaluateTime(expr.right, base, labels);
      if (right.error !== undefined) return right;
      const seconds = timeArithmetic(expr.op, left.seconds, right.seconds);
      return seconds === undefined
        ? { error: TIME_DIVISION_BY_ZERO_MESSAGE, node: expr }
        : { seconds };
    }
    case 'PropertyChainReference':
      return { error: propertyChainTimeMessage(expr), node: expr };
    default:
      return {
        error: `Unknown time expression type: ${(expr as AstNode).$type}`,
        node: expr,
      };
  }
}

/** Whether a time has a relative literal (`+2s`) in it. */
export function containsRelativeTime(expr: TimeExpression | undefined): boolean {
  if (expr?.$type === 'RelativeTimeLiteral') return true;
  return (
    expr?.$type === 'BinaryTimeExpression' &&
    (containsRelativeTime(expr.left) || containsRelativeTime(expr.right))
  );
}

/**
 * The seconds of a time that does not depend on the event before it: a length, such as a duration
 * or a delay. Undefined for a relative time, and for one that is not known.
 */
export const lengthOf = (
  expr: TimeExpression | undefined,
  labels?: EventLabelTimes
): number | undefined =>
  expr && !containsRelativeTime(expr) ? evaluateTime(expr, undefined, labels).seconds : undefined;
