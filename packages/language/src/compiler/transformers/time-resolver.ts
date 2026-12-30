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
  type TimeRange,
  type VariableDeclaration,
} from '../../generated/ast.js';
import {
  type EventLabelTimes,
  evaluateTime,
  eventsAndMarks,
  isOpenEvent,
  isOpenTimeRange,
  labeledEvents,
  lengthOf,
} from '../../utils/time-constants.js';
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
  return expr && evaluateTime(expr, base, labels).seconds;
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
    duration = lengthOf(timeline.duration, labels);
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

/** {@link lengthOf} a duration, with what it is nudged by. */
function nudgedLength(
  expr: TimeExpression | undefined,
  labels: ReadonlyMap<LabeledEvent, EventSpan>,
  nudge: ResolveOptions['nudge']
): number | undefined {
  const length = lengthOf(expr, labels);
  return length === undefined || !expr ? length : length + (nudge?.get(expr) ?? 0);
}

/**
 * `end - start` of a range, also when it follows an event whose end is not known: in `+1s..+5s`
 * both count from the same time.
 */
export function rangeLength(range: TimeRange, labels?: EventLabelTimes): number | undefined {
  if (range.duration) return lengthOf(range.duration, labels);
  if (!range.start || !range.end) return undefined;
  const { start, end } = range;
  const from = (base: number) => {
    const first = evaluateTime(start, base, labels).seconds;
    const last = evaluateTime(end, base, labels).seconds;
    return first === undefined || last === undefined ? undefined : roundTime(last - first);
  };
  return from(0) === from(1) ? from(0) : undefined;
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
      const duration = nudgedLength(item.duration, labels, nudge);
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
    const delay = lengthOf(event.delay, labels);
    const count = itemCount(event);
    if (start === undefined || delay === undefined || count === undefined) return undefined;
    // Open items (`at <anchor>.. [ … ]`): no duration, no end
    if (event.open) return openStaggerSpans(start, delay, count);
    const duration = nudgedLength(event.duration, labels, nudge);
    if (duration === undefined) return undefined;
    return staggerSpans(start, delay, duration, count);
  }

  // TimedEvent
  const range = event.timeRange;
  const start = nudged(range?.start, base, labels, nudge);
  if (start === undefined || !range) return undefined;
  if (range.duration) {
    const duration = nudgedLength(range.duration, labels, nudge);
    return duration === undefined ? undefined : [timedEventSpanFor(start, duration)];
  }
  if (isOpenTimeRange(range)) return [openEventSpan(start)];
  const end = nudged(range.end, base, labels, nudge);
  return end === undefined ? undefined : [timedEventSpan(start, end)];
}
