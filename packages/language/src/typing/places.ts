/**
 * What is known of the place of a time (spec 071): how long its timeline is, and what came before
 * it. The checks of times ask whether their condition can hold there.
 */
import { AstUtils } from 'langium';
import {
  evaluateTimeAt,
  labelSpans,
  resolveTimelineTimes,
} from '../compiler/transformers/time-resolver.js';
import { formatSeconds, roundTime } from '../compiler/transformers/time-schedule.js';
import {
  type InteractionStatement,
  isTimeline,
  type Program,
  type TimeExpression,
  type Timeline,
} from '../generated/ast.js';
import { timelineMediaLength } from '../utils/media-length.js';
import { getTimelines } from '../utils/program-helpers.js';
import {
  type EventLabelTimes,
  referencedEdge,
  timeConstantValue,
} from '../utils/time-constants.js';
import { convertTimeToSeconds } from '../utils/time-units.js';
import {
  ALWAYS,
  atMost,
  below,
  breaks,
  type Condition,
  dividedBy,
  equal,
  minus,
  plus,
  type Sum,
  sumOf,
  times,
} from './conditions.js';

type Time = Sum | undefined;

const START = sumOf(0);
/** The names of what may not be known */
const LENGTH = 'timeline.length';
const BEFORE = 'end of the event before';

/** A media file may play a little longer or shorter than it says. */
const MEDIA_TOLERANCE_SECONDS = 0.1;

const isMedia = ({ provider }: Timeline): boolean => provider === 'video' || provider === 'audio';

/** How long `timeline` is; a video or audio timeline ends with its file. */
export const lengthOfTimeline = (
  timeline: Timeline,
  duration: number | undefined
): number | undefined => (isMedia(timeline) ? timelineMediaLength(timeline) : duration);

const isKnown = (name: string, value: number | undefined): Condition =>
  value === undefined ? ALWAYS : equal(sumOf(name), sumOf(value));

/** Whether a time is a length: a duration, a delay, a step */
export const isNoLength = (length: number): boolean => breaks(below(START, sumOf(length)));

export const isBeforeStart = (start: number): boolean => breaks(atMost(START, sumOf(start)));

/** Whether `end` comes after the `length` of the timeline */
export const isAfterLength = (end: number, length: number): boolean =>
  breaks(atMost(sumOf(end), sumOf(LENGTH)), isKnown(LENGTH, length));

/**
 * Why `position` is no position of `timeline` ("lies …"), or undefined when it is one, or when the
 * length of the timeline is not known. `duration`: of a timeline without a file.
 */
export function outOfPlace(
  position: number,
  timeline: Timeline,
  duration: number | undefined
): string | undefined {
  const at = `at ${formatSeconds(position)}`;
  if (isBeforeStart(position)) {
    return `${at} lies before the start (0s) of timeline "${timeline.name}"`;
  }
  const length = lengthOfTimeline(timeline, duration);
  const margin = sumOf(isMedia(timeline) ? MEDIA_TOLERANCE_SECONDS : 0);
  const isInside = atMost(sumOf(position), plus(sumOf(LENGTH), margin));
  if (length === undefined || !breaks(isInside, isKnown(LENGTH, length))) return undefined;
  return isMedia(timeline)
    ? `${at} lies outside timeline "${timeline.name}": "${timeline.source}" is ${Math.round(length * 100) / 100}s long`
    : `${at} lies outside timeline "${timeline.name}" (0s..${formatSeconds(length)})`;
}

/** A time as a sum, in which the end of the event before it may be a name. */
function timeOf(time: TimeExpression | undefined, labels: EventLabelTimes): Time {
  switch (time?.$type) {
    case 'TimeLiteral':
      return sumOf(convertTimeToSeconds(time.value, time.unit));
    case 'RelativeTimeLiteral':
      return plus(sumOf(BEFORE), sumOf(convertTimeToSeconds(time.value, time.unit)));
    case 'VariableReference': {
      const { seconds } = timeConstantValue(time);
      return seconds === undefined ? undefined : sumOf(seconds);
    }
    case 'EventTimeReference': {
      const edge = referencedEdge(time);
      const event = time.event?.ref;
      const seconds = edge && event && labels.get(event)?.[edge];
      return seconds === undefined ? undefined : sumOf(seconds);
    }
    case 'BinaryTimeExpression': {
      const [left, right] = [timeOf(time.left, labels), timeOf(time.right, labels)];
      const calculate = { '+': plus, '-': minus, '*': times, '/': dividedBy }[time.op];
      return calculate?.(left, right);
    }
    default:
      return undefined;
  }
}

/**
 * Whether a range cannot end after it starts, also when it follows an event whose end is not known:
 * in `+5s..+1s` both count from the same time.
 */
export const endsTooSoon = (
  range: { readonly start?: TimeExpression; readonly end?: TimeExpression },
  labels: EventLabelTimes
): boolean =>
  breaks(
    below(timeOf(range.start, labels), timeOf(range.end, labels)),
    atMost(START, sumOf(BEFORE))
  );

/**
 * What is wrong with the position of a `seek` or a `navigate … at`, in a program that reaches it.
 * The engine ignores such a seek, and navigates to the nearest position that there is. In an action
 * a `seek` is about the timeline that plays then, so the position has to be wrong in all of them.
 */
export function positionProblem(
  { verb, target, position, $container }: InteractionStatement,
  program: Program
): { readonly severity: 'error' | 'warning'; readonly message: string } | undefined {
  if (!position || (verb !== 'seek' && verb !== 'navigate')) return undefined;
  const all = getTimelines(program);
  const own = AstUtils.getContainerOfType($container, isTimeline);
  const timelines =
    verb === 'navigate' ? all.filter(({ name }) => name === target) : own ? [own] : all;
  const problems = timelines.map(timeline => {
    const resolved = resolveTimelineTimes(timeline);
    const time = evaluateTimeAt(position, undefined, labelSpans(timeline, resolved));
    return time === undefined
      ? undefined
      : outOfPlace(roundTime(time), timeline, resolved.duration);
  });
  const [problem] = problems;
  if (problem === undefined || problems.includes(undefined)) return undefined;
  return verb === 'seek'
    ? { severity: 'error', message: `This seek ${problem}, so it does nothing` }
    : {
        severity: 'warning',
        message: `This navigate ${problem}, so it goes to the ${problem.includes('before the start') ? 'start' : 'end'}`,
      };
}
