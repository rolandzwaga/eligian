/**
 * Absolute times of a timeline's events, resolved statically from the AST
 * (audit feature idea #4: inlay hints for sequence, stagger, relative and
 * arithmetic times).
 *
 * Follows the compiler's event loop (timeline-transformer.ts) and uses its
 * scheduling arithmetic (time-schedule.ts), so a resolved time is the time
 * that is compiled. Anything that depends on a runtime value (a property chain
 * as time), or follows such an event through a relative time, is unresolved.
 */
import type { AstNode } from 'langium';
import {
  type Expression,
  isArrayLiteral,
  isMarkDeclaration,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  isVariableDeclaration,
  isVariableReference,
  type LabeledEvent,
  type MarkDeclaration,
  type SequenceItem,
  type StaggerBlock,
  type TimeExpression,
  type Timeline,
  type TimelineEvent,
  type VariableDeclaration,
} from '../../generated/ast.js';
import { containsRelativeTime } from '../../type-system-typir/utils/time-expression.js';
import {
  eventsAndMarks,
  isOpenEvent,
  isOpenTimeRange,
  labeledEvents,
  referencedEdge,
  timeConstantValue,
} from '../../utils/time-constants.js';
import { convertTimeToSeconds } from '../../utils/time-units.js';
import {
  type EventSpan,
  inferredDuration,
  nextBase,
  openEventSpan,
  openStaggerSpans,
  roundTime,
  sequenceSpans,
  staggerSpans,
  type TimeSpan,
  timedEventSpan,
  timedEventSpanFor,
} from './time-schedule.js';

export interface ResolvedTimes {
  /** Spans of each resolved event (one per sequence/stagger item); open ranges have no end. */
  readonly events: ReadonlyMap<TimelineEvent, readonly EventSpan[]>;
  readonly sequenceItems: ReadonlyMap<SequenceItem, TimeSpan>;
  /** The time of each resolved mark. */
  readonly marks: ReadonlyMap<MarkDeclaration, number>;
  /** The explicit duration, else the inferred one when every event resolved. */
  readonly duration: number | undefined;
}

export interface ResolveOptions {
  /** Number of items of a stagger block; defaults to array literals and consts holding one. */
  readonly itemCount?: (stagger: StaggerBlock) => number | undefined;
  /**
   * Seconds added to a time of an event or mark, by its expression: the times as they
   * would be after a drag in the timeline view. A stagger without `at` is its own key.
   */
  readonly nudge?: ReadonlyMap<AstNode, number>;
}

/**
 * Value of a time expression in seconds, with relative literals (`+2s`) taken
 * from `base`. Undefined for runtime values, division by zero, or a relative
 * literal without a known base.
 */
export function evaluateTimeAt(
  expr: TimeExpression | undefined,
  base: number | undefined,
  labels: ReadonlyMap<LabeledEvent, EventSpan> = new Map()
): number | undefined {
  if (!expr) return undefined;
  switch (expr.$type) {
    case 'TimeLiteral':
      return convertTimeToSeconds(expr.value, expr.unit);
    case 'RelativeTimeLiteral':
      return base === undefined ? undefined : base + convertTimeToSeconds(expr.value, expr.unit);
    case 'VariableReference':
      // Idea #10: a time constant (`@beat`)
      return timeConstantValue(expr).seconds;
    case 'EventTimeReference': {
      // Idea #10: `intro.end`, a labeled event resolved earlier in this timeline
      // (an open range has no end), or a mark
      const event = expr.event?.ref;
      const span = event ? labels.get(event) : undefined;
      const edge = referencedEdge(expr);
      return span && edge ? span[edge] : undefined;
    }
    case 'BinaryTimeExpression': {
      const left = evaluateTimeAt(expr.left, base, labels);
      const right = evaluateTimeAt(expr.right, base, labels);
      if (left === undefined || right === undefined) return undefined;
      switch (expr.op) {
        case '+':
          return left + right;
        case '-':
          return left - right;
        case '*':
          return left * right;
        case '/':
          return right === 0 ? undefined : left / right;
        default:
          return undefined;
      }
    }
    default:
      return undefined; // property chain: a runtime value
  }
}

/** Length of an array literal, or of the array literal a const holds. */
export function literalItemCount(
  items: Expression | undefined,
  visiting: Set<VariableDeclaration> = new Set()
): number | undefined {
  if (isArrayLiteral(items)) return items.elements.length;
  if (isVariableReference(items)) {
    const declaration = items.variable?.ref;
    if (!isVariableDeclaration(declaration) || visiting.has(declaration)) return undefined;
    visiting.add(declaration);
    return literalItemCount(declaration.value, visiting);
  }
  return undefined;
}

export function resolveTimelineTimes(
  timeline: Timeline,
  options: ResolveOptions = {}
): ResolvedTimes {
  const itemCount = options.itemCount ?? (stagger => literalItemCount(stagger.items));
  const { nudge } = options;
  const events = new Map<TimelineEvent, readonly EventSpan[]>();
  const sequenceItems = new Map<SequenceItem, TimeSpan>();
  const marks = new Map<MarkDeclaration, number>();
  const labels = new Map<LabeledEvent, EventSpan>();
  let base: number | undefined = 0;
  let allResolved = true;

  for (const event of eventsAndMarks(timeline)) {
    if (isMarkDeclaration(event)) {
      // Not an event: no part of the duration, and no base of a relative time
      const time = nudged(event.time, base, labels, nudge);
      if (time !== undefined) {
        marks.set(event, roundTime(time));
        labels.set(event, openEventSpan(roundTime(time)));
      }
      continue;
    }
    const spans = resolveEvent(event, base, itemCount, sequenceItems, labels, nudge);
    if (isOpenEvent(event)) {
      // An open range is not counted in the duration and leaves the base alone
      if (spans) {
        events.set(event, spans);
        if (isTimedEvent(event) && event.name) labels.set(event, spans[0]);
      }
    } else if (spans) {
      events.set(event, spans);
      if (isTimedEvent(event) && event.name) labels.set(event, spans[0]);
      base = nextBase(base ?? 0, spans);
    } else {
      allResolved = false;
      base = undefined;
    }
  }

  let duration: number | undefined;
  if (timeline.duration) {
    duration = containsRelativeTime(timeline.duration)
      ? undefined
      : evaluateTimeAt(timeline.duration, 0, labels);
    if (duration !== undefined) duration = roundTime(duration);
  } else if (allResolved) {
    duration = inferredDuration([...events.values()].flat());
  }
  return { events, sequenceItems, marks, duration };
}

/** The spans of a timeline's labeled events and marks that resolved (a mark's has no end). */
export function labelSpans(
  timeline: Timeline,
  resolved: ResolvedTimes
): Map<LabeledEvent, EventSpan> {
  const spans = new Map<LabeledEvent, EventSpan>();
  for (const label of labeledEvents(timeline)) {
    if (isMarkDeclaration(label)) {
      const time = resolved.marks.get(label);
      if (time !== undefined) spans.set(label, openEventSpan(time));
      continue;
    }
    const span = isSequenceItem(label)
      ? resolved.sequenceItems.get(label)
      : resolved.events.get(label)?.[0];
    if (span) spans.set(label, span);
  }
  return spans;
}

/** {@link evaluateTimeAt} of a whole time, with what it is nudged by. */
function nudged(
  expr: TimeExpression | undefined,
  base: number | undefined,
  labels: ReadonlyMap<LabeledEvent, EventSpan>,
  nudge: ResolveOptions['nudge']
): number | undefined {
  const time = evaluateTimeAt(expr, base, labels);
  return time === undefined || !expr ? time : time + (nudge?.get(expr) ?? 0);
}

function resolveEvent(
  event: TimelineEvent,
  base: number | undefined,
  itemCount: (stagger: StaggerBlock) => number | undefined,
  sequenceItems: Map<SequenceItem, TimeSpan>,
  labels: Map<LabeledEvent, EventSpan>,
  nudge: ResolveOptions['nudge']
): EventSpan[] | undefined {
  if (isSequenceBlock(event)) {
    if (base === undefined) return undefined;
    const spans: TimeSpan[] = [];
    let current = base;
    for (const item of event.items) {
      // A relative literal in an item's duration counts from that item's start
      const duration = nudged(item.duration, current, labels, nudge);
      if (duration === undefined) return undefined;
      const [span] = sequenceSpans(current, [duration]);
      spans.push(span);
      sequenceItems.set(item, span);
      if (item.name) labels.set(item, span);
      current = span.end;
    }
    return spans;
  }

  if (isStaggerBlock(event)) {
    // Idea #10: `stagger … at <time>` anchors the first item (relative times
    // count from the base); an absolute anchor resolves even without a base
    const start = event.anchor
      ? nudged(event.anchor, base, labels, nudge)
      : base === undefined
        ? undefined
        : base + (nudge?.get(event) ?? 0);
    const delay = evaluateTimeAt(event.delay, base, labels);
    const count = itemCount(event);
    if (start === undefined || delay === undefined || count === undefined) return undefined;
    // Open items (`at <anchor>.. [ … ]`): no duration, no end
    if (event.open) return openStaggerSpans(start, delay, count);
    const duration = nudged(event.duration, base, labels, nudge);
    if (duration === undefined) return undefined;
    return staggerSpans(start, delay, duration, count);
  }

  // TimedEvent
  const range = event.timeRange;
  const start = nudged(range?.start, base, labels, nudge);
  if (start === undefined || !range) return undefined;
  if (range.duration) {
    if (containsRelativeTime(range.duration)) return undefined;
    const duration = nudged(range.duration, 0, labels, nudge);
    return duration === undefined ? undefined : [timedEventSpanFor(start, duration)];
  }
  if (isOpenTimeRange(range)) return [openEventSpan(start)];
  const end = nudged(range.end, base, labels, nudge);
  return end === undefined ? undefined : [timedEventSpan(start, end)];
}
