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
import { type AstNode, AstUtils, GrammarUtils } from 'langium';
import {
  type EventTimeReference,
  type Expression,
  isBinaryExpression,
  isMarkDeclaration,
  isNumberLiteral,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  isTimeValue,
  isUnaryExpression,
  isVariableDeclaration,
  isVariableReference,
  type LabeledEvent,
  type MarkDeclaration,
  type Timeline,
  type TimelineEvent,
  type TimeRange,
  type VariableDeclaration,
  type VariableReference,
} from '../generated/ast.js';
import { convertTimeToSeconds } from './time-units.js';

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
    switch (expr.op) {
      case '+':
        return { seconds: left.seconds + right.seconds };
      case '-':
        return { seconds: left.seconds - right.seconds };
      case '*':
        return { seconds: left.seconds * right.seconds };
      default:
        return right.seconds === 0
          ? { error: `'@${name}' divides a time by zero` }
          : { seconds: left.seconds / right.seconds };
    }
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
 * constants it refers to. Such a constant only has a meaning in times.
 */
export function isTimeConstant(
  declaration: VariableDeclaration,
  visiting: Set<VariableDeclaration> = new Set()
): boolean {
  if (visiting.has(declaration)) return false;
  visiting.add(declaration);
  const involves = (expr: Expression | undefined): boolean => {
    if (!expr) return false;
    if (isTimeValue(expr)) return true;
    if (isUnaryExpression(expr)) return involves(expr.operand);
    if (isBinaryExpression(expr)) return involves(expr.left) || involves(expr.right);
    if (isVariableReference(expr)) {
      const target = expr.variable?.ref;
      return isVariableDeclaration(target) && isTimeConstant(target, visiting);
    }
    return false;
  };
  return involves(declaration.value);
}

/** Message for a time constant used where it has no meaning (an operation argument, ...). */
export const timeConstantMisuseMessage = (name: string): string =>
  `'@${name}' is a time constant: it can only be used in times (at, for, sequence, stagger, duration)`;

/** Message for a time value (`7s`) outside a program-level constant. */
export const TIME_VALUE_PLACEMENT_MESSAGE =
  "A time like 7s can only be the value of a program-level const (const beat = 7s); refer to it as '@beat' in times";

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

/**
 * Whether `target` comes before the time `node` in the body of `timeline`: an
 * earlier event or mark, or an earlier item of the same sequence. True when
 * `node` is in neither an event nor a mark: the header, a route and an
 * interaction may refer to any label.
 */
export function isLabelBefore(target: LabeledEvent, node: AstNode, timeline: Timeline): boolean {
  const holds = (candidate: AstNode) => AstUtils.streamAst(candidate).some(child => child === node);
  const body = eventsAndMarks(timeline);
  const at = body.findIndex(holds);
  if (at === -1) return true;
  const targetAt = body.indexOf(isSequenceItem(target) ? target.$container : target);
  if (at !== targetAt) return at > targetAt;
  const referencing = body[at];
  if (!isSequenceBlock(referencing) || !isSequenceItem(target)) return false;
  return referencing.items.findIndex(holds) > referencing.items.indexOf(target);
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
