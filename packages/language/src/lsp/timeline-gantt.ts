/**
 * Data of the "Eligian Timeline" view (audit idea #20, phase 2): one swimlane
 * per timeline, a bar per event with its resolved times (the shared resolver,
 * as the inlay hints, the Outline and the compiler), packed into lanes so
 * events that run at the same time sit below each other.
 *
 * Parse-free: computed from the language server's already-built AST and sent
 * to the extension through the {@link TIMELINE_GANTT_REQUEST} request.
 */
import { type AstNode, AstUtils } from 'langium';
import type { Range } from 'vscode-languageserver-types';
import { timelineUri } from '../compiler/transformers/navigate-operations.js';
import { resolveRouteTime } from '../compiler/transformers/route-times.js';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { type EventSpan, isOpenSpan } from '../compiler/transformers/time-schedule.js';
import {
  isArrayLiteral,
  isInlineEndableAction,
  isMarkDeclaration,
  isRelativeTimeLiteral,
  isSequenceBlock,
  isStaggerBlock,
  isTimedEvent,
  type MarkDeclaration,
  type Program,
  type RouteDeclaration,
  type SequenceItem,
  type StaggerBlock,
  type TimedEvent,
  type Timeline,
  type TimelineEvent,
} from '../generated/ast.js';
import { busySeconds } from '../typing/durations.js';
import { timelineMediaLength } from '../utils/media-length.js';
import { getTimelines } from '../utils/program-helpers.js';
import { eventsAndMarks, isOpenEvent } from '../utils/time-constants.js';
import { eventSummary } from './eligian-document-symbol-provider.js';

/** LSP request: the timelines of a document, for the timeline view. */
export const TIMELINE_GANTT_REQUEST = 'eligian/timelineGantt';

export interface TimelineGanttParams {
  textDocument: { uri: string };
  /** The version of the document the client has; the answer waits until the server has it too */
  version?: number;
}

/** What of a bar can be dragged: the whole, or an edge (`timeline-edit.ts` has the edits). */
export type GanttDrag = 'move' | 'start' | 'end';

export interface GanttBar {
  /** Its place in the source order of the timeline's bars: the same after a change of times */
  readonly id: number;
  /** Short name: `at`, a label (`intro`), `sequence 2/6`, `stagger 1/3` */
  readonly label: string;
  /** What it does: the first text it shows and its calls */
  readonly detail: string;
  readonly kind: 'at' | 'sequence' | 'stagger';
  readonly start: number;
  /** The end; for an open range (`at 5s..`) the end of the timeline */
  readonly end: number;
  /** An open range (`at 5s..`, open stagger items): runs until the timeline is left */
  readonly open?: true;
  /**
   * How many seconds its first steps take, when they say so: longer than the bar, they go on after
   * its end (spec 071)
   */
  readonly busy?: number;
  /** Row inside the timeline's swimlane (0 = top); bars of a row never overlap */
  readonly lane: number;
  /** The event's source (an `at` event, a sequence item, a stagger block) */
  readonly range: Range;
  /** What dragging can change */
  readonly drag: readonly GanttDrag[];
}

/** A route or a mark: a named position. */
export interface GanttRoute {
  readonly name: string;
  /** Resolved position in seconds */
  readonly position: number;
  /** The `route …` / `mark …` declaration */
  readonly range: Range;
}

export interface GanttTimeline {
  readonly name: string;
  /** The engine uri, for `eligian.previewAt` */
  readonly uri: string;
  readonly provider: string;
  /** The explicit or inferred duration (0 without timed events) */
  readonly duration: number;
  readonly lanes: number;
  readonly bars: readonly GanttBar[];
  /** `on enter` / `on leave` blocks: run when the timeline is entered / left */
  readonly lifecycle: readonly ('enter' | 'leave')[];
  /** Events whose time is only known at runtime (not drawn) */
  readonly unresolved: number;
  /** Routes whose position resolved, in source order */
  readonly routes: readonly GanttRoute[];
  /** Marks whose time resolved, in source order */
  readonly marks: readonly GanttRoute[];
  /** The timeline's `timeline "name"` header */
  readonly range: Range;
  /**
   * The last time a route or a mark can have: the length of the file of a video or audio
   * timeline, else the duration. Absent when it is not known.
   */
  readonly lastPosition?: number;
}

/** The timelines of `program`, with their bars. */
export function timelineGantt(program: Program): GanttTimeline[] {
  return getTimelines(program).flatMap(timeline => {
    const range = rangeOf(timeline);
    return range ? [ganttTimeline(timeline, range)] : [];
  });
}

/** What a timeline shows, before the bars get their lanes, each with its AST node. */
export interface TimelineItems {
  readonly bars: readonly (Omit<GanttBar, 'lane'> & { readonly node: DraggableNode })[];
  readonly routes: readonly (GanttRoute & { readonly node: RouteDeclaration })[];
  readonly marks: readonly (GanttRoute & { readonly node: MarkDeclaration })[];
  readonly duration: number;
  /** Its duration is known: its own, or every event has a time */
  readonly hasDuration: boolean;
  /** The timeline has a `duration …` of its own; without one it ends with its last event */
  readonly hasOwnDuration: boolean;
  readonly unresolved: number;
}

type DraggableNode = TimedEvent | SequenceItem | StaggerBlock;

/** The items of `timeline`, with some of its times nudged (what a drag would do). */
export function timelineItems(
  timeline: Timeline,
  nudge?: ReadonlyMap<AstNode, number>
): TimelineItems {
  const times = resolveTimelineTimes(timeline, { nudge });
  const bars: Omit<TimelineItems['bars'][number], 'id'>[] = [];
  const closable = closableEvents(timeline);
  let unresolved = 0;
  for (const event of timeline.events) {
    const spans = times.events.get(event);
    if (!spans || spans.length === 0) {
      unresolved++;
      continue;
    }
    bars.push(...eventBars(event, spans, times.sequenceItems, closable.has(event)));
  }
  // Open ranges run to the end of the timeline: its duration, else the last closed end
  const closedEnd = Math.max(0, ...bars.filter(bar => !bar.open).map(bar => bar.end));
  const duration = times.duration ?? closedEnd;
  return {
    duration,
    hasDuration: times.duration !== undefined,
    hasOwnDuration: timeline.duration !== undefined && times.duration !== undefined,
    unresolved,
    bars: bars.map((bar, id) => ({
      id,
      ...bar,
      ...(bar.open ? { end: Math.max(duration, bar.start) } : {}),
    })),
    routes: timeline.routes.flatMap(route => {
      const position = resolveRouteTime(route, times);
      const routeRange = rangeOf(route);
      return route.name !== undefined && position !== undefined && routeRange
        ? [
            {
              name: route.name,
              position: position + (nudge?.get(route.time) ?? 0),
              range: routeRange,
              node: route,
            },
          ]
        : [];
    }),
    marks: [...times.marks].flatMap(([mark, position]) => {
      const markRange = rangeOf(mark);
      return markRange ? [{ name: mark.name, position, range: markRange, node: mark }] : [];
    }),
  };
}

/**
 * The open ranges that can get an end by dragging: with one, an event becomes the
 * "previous event" of what follows, so nothing may count from there.
 */
function closableEvents(timeline: Timeline): ReadonlySet<AstNode> {
  const closable = new Set<AstNode>();
  let isCountedFrom = false;
  for (const event of [...eventsAndMarks(timeline)].reverse()) {
    const counts =
      isSequenceBlock(event) ||
      (isStaggerBlock(event) && !event.anchor) ||
      AstUtils.streamAst(event).some(isRelativeTimeLiteral);
    if (isOpenEvent(event) && !isCountedFrom) closable.add(event);
    // What follows a closed event counts from that one
    isCountedFrom = counts || (isCountedFrom && (isMarkDeclaration(event) || isOpenEvent(event)));
  }
  // A route or a note counts from the events before it, also when it is written after the last of them
  const relative = [...timeline.routes, ...timeline.notes].filter(node =>
    AstUtils.streamAst(node).some(isRelativeTimeLiteral)
  );
  return relative.length > 0 ? new Set() : closable;
}

function ganttTimeline(timeline: Timeline, range: Range): GanttTimeline {
  const { bars, routes, marks, duration, hasDuration, unresolved } = timelineItems(timeline);
  const isMedia = timeline.provider === 'video' || timeline.provider === 'audio';
  const length = isMedia ? timelineMediaLength(timeline) : undefined;
  const last = isMedia ? length && Math.floor(length * 1000) / 1000 : duration;
  const busyOf = busySeconds(timeline);
  const items = new Map<AstNode, number>();
  const packed = pack(
    bars.map(({ node, ...bar }) => {
      // The bars of a stagger are in the order of its items
      const index = items.get(node) ?? 0;
      items.set(node, index + 1);
      const times = busyOf.get(node) ?? [];
      const busy = times[index] ?? times[0] ?? 0;
      return { ...bar, ...(busy > 0 && { busy }) };
    })
  );
  return {
    name: timeline.name,
    uri: timelineUri(timeline),
    provider: timeline.provider,
    duration,
    lanes: packed.lanes,
    bars: packed.bars,
    lifecycle: timeline.lifecycle.map(block => block.kind as 'enter' | 'leave'),
    unresolved,
    routes: routes.map(({ node: _, ...route }) => route),
    marks: marks.map(({ node: _, ...mark }) => mark),
    ...(last !== undefined && (isMedia || hasDuration) ? { lastPosition: last } : {}),
    range,
  };
}

function eventBars(
  event: TimelineEvent,
  spans: readonly EventSpan[],
  itemSpans: ReturnType<typeof resolveTimelineTimes>['sequenceItems'],
  canClose: boolean
): Omit<TimelineItems['bars'][number], 'id'>[] {
  if (isTimedEvent(event)) {
    const range = rangeOf(event);
    const action = event.action;
    const body = isInlineEndableAction(action) ? action.startOperations : action ? [action] : [];
    return range
      ? [
          {
            label: event.name ?? 'at',
            detail: eventSummary(body),
            kind: 'at',
            ...bar(spans[0]),
            range,
            node: event,
            drag: isOpenSpan(spans[0]) && !canClose ? ['move', 'start'] : ['move', 'start', 'end'],
          },
        ]
      : [];
  }
  if (isSequenceBlock(event)) {
    return event.items.flatMap((item, index) => {
      const span = itemSpans.get(item);
      const range = rangeOf(item);
      if (!span || !range) return [];
      const label = item.name ?? `sequence ${index + 1}/${event.items.length}`;
      const body = item.actionCall ? [item.actionCall] : item.startOps;
      // The first item starts where the previous event ends: nothing in the sequence says when
      const drag: GanttDrag[] = index === 0 ? ['end'] : ['move', 'start', 'end'];
      return [
        {
          label,
          detail: eventSummary(body),
          kind: 'sequence' as const,
          ...span,
          range,
          node: item,
          drag,
        },
      ];
    });
  }
  if (isStaggerBlock(event)) {
    const range = rangeOf(event);
    if (!range) return [];
    const detail = eventSummary(event.actionCall ? [event.actionCall] : event.startOps);
    const items = isArrayLiteral(event.items) ? event.items.elements : [];
    return spans.map((span, index) => {
      const item = items[index]?.$cstNode?.text;
      return {
        label: `stagger ${index + 1}/${spans.length}${item ? ` ${item}` : ''}`,
        detail,
        kind: 'stagger' as const,
        ...bar(span),
        range,
        node: event,
        drag: isOpenSpan(span) ? (['move', 'start'] as const) : (['move', 'end'] as const),
      };
    });
  }
  return [];
}

/** The times of a bar; an open range ends where it starts until it is stretched to the timeline's end. */
const bar = (span: EventSpan): { start: number; end: number; open?: true } =>
  isOpenSpan(span) ? { start: span.start, end: span.start, open: true } : span;

/** In seconds: what a bar without a length takes in its lane. */
const SMALLEST_LENGTH = 0.001;

/**
 * Greedy interval packing: in start order, each bar goes into the first lane
 * whose last bar has ended (touching bars share a lane).
 * An open range at the very end has no length, and is drawn as a small bar: nothing else that
 * starts there fits in its lane.
 */
export function pack<T extends { start: number; end: number }>(
  bars: readonly T[]
): { bars: (T & { lane: number })[]; lanes: number } {
  const laneEnds: number[] = [];
  const order = bars.map((bar, index) => ({ bar, index }));
  order.sort((a, b) => a.bar.start - b.bar.start || a.index - b.index);
  const placed = order.map(({ bar }) => {
    let lane = laneEnds.findIndex(end => end <= bar.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = Math.max(bar.end, bar.start + SMALLEST_LENGTH);
    return { ...bar, lane };
  });
  return { bars: placed, lanes: laneEnds.length };
}

function rangeOf(node: AstNode): Range | undefined {
  return node.$cstNode?.range;
}
