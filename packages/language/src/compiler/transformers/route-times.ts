/**
 * Route positions (spec 061 phase 1): the time of `route "<name>" at <time>`
 * in seconds, resolved statically from the AST with the timeline's time
 * resolver, so a route is compiled, validated and shown in the IDE at the
 * same position.
 *
 * The time of a note (`note "Ask" at 5s`) works the same. A route's time is a time slot: literals, time constants, labels of its
 * timeline (also ones declared after it) and relative literals, which count
 * from the end of the events before it in the body (FR-007-FR-009).
 */
import { AstUtils } from 'langium';
import {
  isEventTimeReference,
  isPropertyChainReference,
  isVariableReference,
  type NoteDeclaration,
  type Program,
  type RouteDeclaration,
  type TimeExpression,
  type Timeline,
} from '../../generated/ast.js';
import { timelineMediaLength } from '../../utils/media-length.js';
import { getTimelines } from '../../utils/program-helpers.js';
import { isOpenEvent, referencedEdge, timeConstantValue } from '../../utils/time-constants.js';
import {
  evaluateTimeAt,
  labelSpans,
  type ResolvedTimes,
  resolveTimelineTimes,
} from './time-resolver.js';
import { formatSeconds, nextBase, roundTime } from './time-schedule.js';

/** Every route of the program in program order: timelines in getTimelines order, then source order (FR-013). */
export function programRoutes(program: Program): readonly RouteDeclaration[] {
  return getTimelines(program).flatMap(timeline => timeline.routes);
}

/**
 * The base a relative literal in the route's time counts from (FR-009): what
 * resolveTimelineTimes' loop holds before the first event that comes after the
 * route in the body. An open event leaves it alone, a resolved closed event
 * moves it to the end of its spans, an unresolved closed event makes it unknown.
 */
export function routeBase(
  route: RouteDeclaration | NoteDeclaration,
  resolved: ResolvedTimes
): number | undefined {
  const routeOffset = route.$cstNode?.offset;
  let base: number | undefined = 0;
  if (routeOffset === undefined) return base;
  for (const event of route.$container.events) {
    const offset = event.$cstNode?.offset;
    if (offset === undefined || offset >= routeOffset) break;
    if (isOpenEvent(event)) continue;
    const spans = resolved.events.get(event);
    base = spans ? nextBase(base ?? 0, spans) : undefined;
  }
  return base;
}

/**
 * The route's position in seconds, rounded with roundTime, or undefined when
 * it is not known at compile time (FR-007-FR-010). Callers that already
 * resolved the route's timeline pass theirs.
 */
export function resolveRouteTime(
  route: RouteDeclaration | NoteDeclaration,
  resolved: ResolvedTimes = resolveTimelineTimes(route.$container)
): number | undefined {
  if (route.time === undefined) return undefined;
  const position = evaluateTimeAt(
    route.time,
    routeBase(route, resolved),
    labelSpans(route.$container, resolved)
  );
  return position === undefined ? undefined : roundTime(position);
}

/**
 * Whether an existing check already reports a node inside the time (A-1), so
 * an unknown route time is not reported twice: a property chain, a reference
 * to a constant that is not a time or does not exist, and a label reference
 * that does not resolve, names an edge other than start / end, or the end of
 * an open range.
 */
export function reportedElsewhere(time: TimeExpression): boolean {
  return AstUtils.streamAst(time).some(node => {
    if (isPropertyChainReference(node)) return true;
    if (isVariableReference(node)) {
      return !node.variable?.ref || timeConstantValue(node).error !== undefined;
    }
    if (isEventTimeReference(node)) {
      const event = node.event?.ref;
      const edge = referencedEdge(node);
      return !event || !edge || (edge === 'end' && isOpenEvent(event));
    }
    return false;
  });
}

/** Shared text: the validator and the compiler's TransformError say the same. */
/** A media file may play a little longer or shorter than it says. */
const MEDIA_TOLERANCE_SECONDS = 0.1;

/**
 * Why `position` is no position of `timeline` ("lies …"), or undefined when it
 * is one. A video or audio timeline ends with its file, whose length may be
 * unknown; another one ends at `duration`.
 */
export function outsideTimeline(
  position: number,
  timeline: Timeline,
  duration: number | undefined
): string | undefined {
  const at = `at ${formatSeconds(position)}`;
  if (position < 0) return `${at} lies before the start (0s) of timeline "${timeline.name}"`;
  if (timeline.provider === 'video' || timeline.provider === 'audio') {
    const length = timelineMediaLength(timeline);
    return length !== undefined && position > length + MEDIA_TOLERANCE_SECONDS
      ? `${at} lies outside timeline "${timeline.name}": "${timeline.source}" is ${Math.round(length * 100) / 100}s long`
      : undefined;
  }
  return duration !== undefined && position > duration
    ? `${at} lies outside timeline "${timeline.name}" (0s..${formatSeconds(duration)})`
    : undefined;
}

export const markTimeUnknownMessage = (name: string): string =>
  `The time of mark '${name}' is not known at compile time: use times, constants, and labels and marks before it`;

/** The same for a note, which may also refer to what comes after it. */
export const NOTE_TIME_UNKNOWN_MESSAGE =
  'The time of this note is not known at compile time: use times, constants, labels and marks of this timeline';

/** The same for a route. */
export const routeTimeUnknownMessage = (name: string): string =>
  `The time of route '${name}' is not known at compile time: use times, constants and labels of this timeline`;
