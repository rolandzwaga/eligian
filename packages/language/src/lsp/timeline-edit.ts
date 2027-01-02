/**
 * Drag to edit in the "Eligian Timeline" view: the text edits that move or
 * resize a bar, a route or a mark (request {@link TIMELINE_EDIT_REQUEST}).
 *
 * An edit keeps what the author wrote and changes as little as possible. In
 * `intro.end + 2s` only the `2s` changes; a time without a number of its own
 * (`intro.end`, `@beat`, `@beat * 2`) gets an offset (`intro.end + 0.5s`), and
 * loses it again when it is dragged back. So an event stays attached to what
 * it was attached to, and a time constant keeps its value for everything else
 * that uses it.
 *
 * An open range (`at intro.start.. show()`) whose end is dragged gets a length:
 * `at intro.start for 4s show()`.
 */
import { type AstNode, type CstNode, GrammarUtils } from 'langium';
import type { TextEdit } from 'vscode-languageserver-types';
import {
  isBinaryTimeExpression,
  isRelativeTimeLiteral,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  isTimeLiteral,
  type Program,
  type SequenceItem,
  type StaggerBlock,
  type TimedEvent,
  type TimeExpression,
} from '../generated/ast.js';
import { getTimelines } from '../utils/program-helpers.js';
import { convertTimeToSeconds } from '../utils/time-units.js';
import { type GanttDrag, type TimelineItems, timelineItems } from './timeline-gantt.js';

/** LSP request: what moves along when a bar, route or mark is dragged. */
export const TIMELINE_GRAB_REQUEST = 'eligian/timelineGrab';

/** LSP request: the edits that put it at another time. */
export const TIMELINE_EDIT_REQUEST = 'eligian/timelineEdit';

/** What is dragged, in the timeline view's data of one version of the document. */
export interface TimelineGrab {
  /** Index of the timeline */
  timeline: number;
  kind: 'bar' | 'route' | 'mark';
  /** The bar's `id`, or the index of the route or mark */
  id: number;
  /** The whole, or one of its edges */
  drag: GanttDrag;
}

export interface TimelineGrabParams extends TimelineGrab {
  textDocument: { uri: string };
  /** The version the view shows; a document that changed since then has no answer */
  version: number;
}

export interface TimelineEditParams extends TimelineGrabParams {
  /** How far, in seconds (negative: earlier) */
  by: number;
}

/**
 * How far everything in the timeline moves for each second of the drag: 1 for
 * what is dragged and what is attached to it, 0 for the rest. Times are sums
 * of times, so this holds for any distance.
 */
export interface TimelineEffects {
  /** By bar `id` */
  bars: { start: number; end: number }[];
  routes: number[];
  marks: number[];
  /** Of the timeline's own duration; absent when it ends with its last event */
  duration?: number;
}

/** A time that a drag changes, and which way. */
interface Change {
  readonly owner: AstNode;
  readonly property: string;
  /** Undefined for the missing `at` of a stagger */
  readonly time: TimeExpression | undefined;
  readonly sign: 1 | -1;
}

/** The edits for a drag `by` seconds, or undefined when there is no such thing to drag. */
export function timelineEdit(
  program: Program,
  grab: TimelineGrab,
  by: number
): TextEdit[] | undefined {
  const grabbed = grabbedChanges(program, grab);
  if (!grabbed) return undefined;
  if (tidy(by) === 0) return [];
  const { changes, closes } = grabbed;
  if (closes) return closing(closes.node, closes.end - closes.start + by);
  return changes.flatMap(({ owner, property, time, sign }) => {
    if (time) return shift(owner, property, time, sign * by);
    // A stagger without `at`: its first item starts where the previous event ends
    const items = GrammarUtils.findNodeForProperty(owner.$cstNode, 'items');
    return items ? [insertAfter(items, ` at ${relative(by, 's')}`)] : [];
  });
}

/** What moves along with a drag, or undefined when there is no such thing to drag. */
export function timelineEffects(program: Program, grab: TimelineGrab): TimelineEffects | undefined {
  const grabbed = grabbedChanges(program, grab);
  if (!grabbed) return undefined;
  const { timeline, items, changes, closes } = grabbed;
  const after = timelineItems(
    timeline,
    new Map(changes.map(({ owner, time, sign }) => [time ?? owner, sign]))
  );
  return {
    bars: items.bars.map((bar, id) => ({
      start: tidy(after.bars[id].start - bar.start),
      // An open range ends with the timeline, unless this drag gives it an end
      end: bar.open ? Number(bar === closes) : tidy(after.bars[id].end - bar.end),
    })),
    routes: items.routes.map((route, i) => tidy(after.routes[i].position - route.position)),
    marks: items.marks.map((mark, i) => tidy(after.marks[i].position - mark.position)),
    ...(items.hasOwnDuration ? { duration: tidy(after.duration - items.duration) } : {}),
  };
}

function grabbedChanges(program: Program, { timeline: index, kind, id, drag }: TimelineGrab) {
  const timeline = getTimelines(program)[index];
  if (!timeline) return undefined;
  const items = timelineItems(timeline);
  const bar = kind === 'bar' ? items.bars[id] : undefined;
  const changes =
    kind === 'bar' ? barChanges(bar, drag) : positionChanges(items[`${kind}s`][id], drag);
  const closes = bar?.open && drag === 'end' ? bar : undefined;
  return changes && { timeline, items, changes, closes };
}

function positionChanges(
  at: TimelineItems['routes' | 'marks'][number] | undefined,
  drag: GanttDrag
): Change[] | undefined {
  return at && drag === 'move'
    ? [{ owner: at.node, property: 'time', time: at.node.time, sign: 1 }]
    : undefined;
}

function barChanges(
  bar: TimelineItems['bars'][number] | undefined,
  drag: GanttDrag
): Change[] | undefined {
  if (!bar?.drag.includes(drag)) return undefined;
  const { node } = bar;
  if (isSequenceItem(node)) return sequenceItemChanges(node, drag);
  return isStaggerBlock(node) ? staggerChanges(node, drag) : timedEventChanges(node, drag);
}

function timedEventChanges({ timeRange }: TimedEvent, drag: GanttDrag): Change[] {
  const { start, end, duration } = timeRange;
  const changes: Change[] = [];
  const add = (property: string, time: TimeExpression, sign: 1 | -1) =>
    changes.push({ owner: timeRange, property, time, sign });
  if (drag !== 'end') add('start', start, 1);
  // `at 2s for 3s`: moving keeps the length, dragging the start keeps the end
  if (duration && drag !== 'move') add('duration', duration, drag === 'end' ? 1 : -1);
  if (end && drag !== 'start') add('end', end, 1);
  // Nothing to change for the end of an open range: it is written (`closing`)
  return changes;
}

/**
 * A sequence item has a length and no position: it starts where the item before
 * it ends. So moving it changes the length of that one, and like its own end it
 * takes the items after it along; its start moves only that boundary.
 */
function sequenceItemChanges(item: SequenceItem, drag: GanttDrag): Change[] {
  const length = (owner: SequenceItem, sign: 1 | -1): Change => ({
    owner,
    property: 'duration',
    time: owner.duration,
    sign,
  });
  if (drag === 'end') return [length(item, 1)];
  const { items } = item.$container;
  const before = length(items[items.indexOf(item) - 1], 1);
  return drag === 'move' ? [before] : [before, length(item, -1)];
}

/** The items of a stagger share one start and one length, so they move together. */
const staggerChanges = (stagger: StaggerBlock, drag: GanttDrag): Change[] => [
  drag === 'end'
    ? { owner: stagger, property: 'duration', time: stagger.duration, sign: 1 }
    : { owner: stagger, property: 'anchor', time: stagger.anchor, sign: 1 },
];

/** An open range gets a length: `2s..` → `2s for 3s`. */
function closing(node: AstNode, length: number): TextEdit[] {
  const range = isTimedEvent(node) ? node.timeRange : undefined;
  const whole = range?.$cstNode;
  const start = GrammarUtils.findNodeForProperty(whole, 'start');
  if (!whole || !start) return [];
  return [
    {
      range: { start: start.range.end, end: whole.range.end },
      newText: ` for ${timeText(length, 's')}`,
    },
  ];
}

/** The edits that add `by` seconds to the time in `property` of `owner`. */
function shift(owner: AstNode, property: string, time: TimeExpression, by: number): TextEdit[] {
  const whole = GrammarUtils.findNodeForProperty(owner.$cstNode, property);
  return whole ? [shiftOwnNumber(time, by) ?? insertAfter(whole, offset(by, 's'))] : [];
}

/**
 * The last number that is added to (or subtracted from) the rest: the `2s` of
 * `intro.end + 2s`, the whole of `5s`. Undefined when there is none, or when
 * changing it would need a negative number.
 */
function shiftOwnNumber(time: TimeExpression, by: number): TextEdit | undefined {
  if (isTimeLiteral(time) && time.$cstNode) {
    const value = tidy(convertTimeToSeconds(time.value, time.unit) + by);
    return value < 0 ? undefined : replace(time.$cstNode, timeText(value, time.unit));
  }
  if (isRelativeTimeLiteral(time) && time.$cstNode) {
    const value = convertTimeToSeconds(time.value, time.unit) + by;
    return replace(time.$cstNode, relative(value, time.unit));
  }
  if (!isBinaryTimeExpression(time) || (time.op !== '+' && time.op !== '-')) return undefined;
  const { right } = time;
  const op = GrammarUtils.findNodeForProperty(time.$cstNode, 'op');
  const number = GrammarUtils.findNodeForProperty(time.$cstNode, 'right');
  if (isTimeLiteral(right) && op && number) {
    const written = convertTimeToSeconds(right.value, right.unit);
    const text = offset((time.op === '-' ? -written : written) + by, right.unit);
    // From the end of what is before the operator, so no gap is left behind
    const before = op.root.fullText.slice(0, op.offset).trimEnd().split('\n');
    const start = { line: before.length - 1, character: before[before.length - 1].length };
    return { range: { start, end: number.range.end }, newText: text };
  }
  return shiftOwnNumber(time.left, by);
}

/** ` + 2s`, ` - 500ms`, or nothing for no offset. */
function offset(seconds: number, unit: string | undefined): string {
  const value = tidy(seconds);
  if (value === 0) return '';
  return ` ${value < 0 ? '-' : '+'} ${timeText(Math.abs(value), unit)}`;
}

/** A time from the end of the previous event: `+2s`, `+0s - 2s`. */
const relative = (seconds: number, unit: string | undefined): string =>
  tidy(seconds) < 0 ? `+0s${offset(seconds, unit)}` : `+${timeText(tidy(seconds), unit)}`;

/** `seconds` in the unit the author used, or in seconds when that gives a long fraction. */
export function timeText(seconds: number, unit: string | undefined): string {
  if (unit === undefined) return `${tidy(seconds)}`; // seconds
  const inUnit = seconds / convertTimeToSeconds(1, unit);
  const rounded = Math.round(inUnit * 100) / 100;
  if (unit === 's' || Math.abs(rounded - inUnit) > 1e-9) return `${tidy(seconds)}s`;
  return `${rounded}${unit}`;
}

/** Whole milliseconds. */
const tidy = (seconds: number): number => Math.round(seconds * 1000) / 1000 || 0;

const replace = (node: CstNode, newText: string): TextEdit => ({ range: node.range, newText });

const insertAfter = (node: CstNode, newText: string): TextEdit => ({
  range: { start: node.range.end, end: node.range.end },
  newText,
});
