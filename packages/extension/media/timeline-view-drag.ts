/**
 * Dragging in the "Eligian Timeline" view: what of a bar the pointer has, how
 * far it goes, and where every bar is then. Pure (numbers in, numbers out), so
 * it is tested without a webview; the source edits are the language server's
 * (`timeline-edit.ts`), and so is what moves along ({@link TimelineEffects}).
 *
 * What is drawn during a drag is what is there after it: the rows and the
 * scale do not change when the edited source comes back. And a bar never
 * leaves its lane, so what is dragged back is back where it was.
 */
import type { GanttBar, GanttDrag, GanttTimeline, TimelineEffects } from '@eligian/language';

/** How near an edge the pointer grabs it, and how near a time it snaps, in pixels. */
export const EDGE_PIXELS = 8;
export const SNAP_PIXELS = 6;

/** Movement under this many pixels is a click. */
export const CLICK_PIXELS = 3;

/** What the pointer has at `x` pixels in a bar of `width` pixels, or undefined for nothing. */
export function grabbed(
  x: number,
  width: number,
  allowed: readonly GanttDrag[]
): GanttDrag | undefined {
  // A narrow bar keeps a middle to move it by
  const edge = allowed.includes('move') ? Math.min(EDGE_PIXELS, width / 4) : EDGE_PIXELS;
  if (allowed.includes('end') && x >= width - edge) return 'end';
  if (allowed.includes('start') && x <= edge) return 'start';
  return allowed.includes('move') ? 'move' : undefined;
}

/** The step times are rounded to at this scale: a round number, about three pixels or more. */
export function gridStep(secondsPerPixel: number): number {
  const steps = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 5, 10, 30, 60];
  return steps.find(step => step >= secondsPerPixel * 3) ?? 60;
}

const round = (seconds: number) => Math.round(seconds * 1000) / 1000 || 0;

/** The dragged thing: a bar, or a route or mark (no end). */
export interface Dragged {
  readonly start: number;
  /** Absent for a route, a mark and an open range */
  readonly end?: number;
  readonly drag: GanttDrag;
}

export interface DragContext {
  readonly timeline: GanttTimeline;
  readonly effects: TimelineEffects;
  readonly secondsPerPixel: number;
  /** The preview's position, to snap to */
  readonly playhead?: number;
}

/**
 * How many seconds `pixels` of movement are, and the time of something else
 * that an edge snapped to. An edge snaps to what is near and does not move
 * along, else to the grid; `free` (Alt) turns the first off and makes the grid
 * a hundredth of a second.
 */
export function dragBy(
  { start, end, drag }: Dragged,
  pixels: number,
  context: DragContext,
  free = false
): { by: number; snapped?: number } {
  const { secondsPerPixel } = context;
  // Back at the start of the drag is back at the time it had, also when that is not on the grid
  if (Math.abs(pixels) < CLICK_PIXELS) return { by: 0 };
  const step = free ? 0.01 : gridStep(secondsPerPixel);
  const raw = pixels * secondsPerPixel;
  const edge = drag === 'end' && end !== undefined ? end : start;
  let by = Math.round((edge + raw) / step) * step - edge;
  let snapped: number | undefined;
  if (!free) {
    // The nearest target of any edge that moves
    let nearest = SNAP_PIXELS * secondsPerPixel;
    for (const moving of drag === 'move' && end !== undefined ? [start, end] : [edge]) {
      for (const target of snapTargets(context)) {
        const distance = Math.abs(moving + raw - target);
        if (distance < nearest) {
          nearest = distance;
          by = target - moving;
          snapped = target;
        }
      }
    }
  }
  const { least, most } = limits(context, step);
  const limited = Math.min(most, Math.max(least, by));
  return { by: round(limited), ...(snapped === undefined || limited !== by ? {} : { snapped }) };
}

/** Whether the drag gives this open range an end. */
const closes = (moves: TimelineEffects['bars'][number]) => moves.end !== 0;

/** The times that stay where they are: 0, edges of bars, routes, marks and the playhead. */
function snapTargets({ timeline, effects, playhead }: DragContext): number[] {
  const times = [0];
  for (const bar of timeline.bars) {
    const moves = effects.bars[bar.id];
    if (moves.start === 0) times.push(bar.start);
    if (moves.end === 0 && !bar.open) times.push(bar.end);
  }
  timeline.routes.forEach((route, i) => {
    if (effects.routes[i] === 0) times.push(route.position);
  });
  timeline.marks.forEach((mark, i) => {
    if (effects.marks[i] === 0) times.push(mark.position);
  });
  if (playhead !== undefined) times.push(round(playhead));
  return times;
}

/**
 * How far a drag can go: nothing that moves gets before 0, and no bar that
 * gets shorter (the dragged one, or one attached to it) gets shorter than a
 * step. What is already past a limit cannot get further past it.
 */
function limits({ timeline, effects }: DragContext, step: number): { least: number; most: number } {
  let least = Number.NEGATIVE_INFINITY;
  let most = Number.POSITIVE_INFINITY;
  const keep = (value: number, perSecond: number, atLeast: number) => {
    const room = Math.max(0, value - atLeast);
    if (perSecond > 0) least = Math.max(least, -room / perSecond);
    if (perSecond < 0) most = Math.min(most, room / -perSecond);
  };
  for (const bar of timeline.bars) {
    const moves = effects.bars[bar.id];
    keep(bar.start, moves.start, 0);
    if (!bar.open || closes(moves)) keep(bar.end - bar.start, moves.end - moves.start, step);
    // Until the end of the timeline is what it was already
    if (bar.open && closes(moves)) most = 0;
  }
  timeline.routes.forEach((route, i) => {
    keep(route.position, effects.routes[i], 0);
  });
  timeline.marks.forEach((mark, i) => {
    keep(mark.position, effects.marks[i], 0);
  });
  return { least, most };
}

/** `timeline` with everything where it is after a drag of `by` seconds. */
export function dragged(
  timeline: GanttTimeline,
  effects: TimelineEffects,
  by: number
): GanttTimeline {
  const closedEnd = (bars: readonly GanttBar[]) =>
    Math.max(0, ...bars.filter(bar => !bar.open).map(bar => bar.end));
  const moved = timeline.bars.map(({ open, ...bar }) => ({
    ...bar,
    ...(open && !closes(effects.bars[bar.id]) ? { open } : {}),
    start: round(bar.start + effects.bars[bar.id].start * by),
    end: round(bar.end + effects.bars[bar.id].end * by),
  }));
  // Without a duration of its own a timeline ends with its last event; open ranges end with it
  const duration =
    effects.duration === undefined
      ? closedEnd(moved)
      : round(timeline.duration + effects.duration * by);
  return {
    ...timeline,
    duration,
    bars: moved.map(bar => (bar.open ? { ...bar, end: Math.max(duration, bar.start) } : bar)),
    routes: timeline.routes.map((route, i) => ({
      ...route,
      position: round(route.position + effects.routes[i] * by),
    })),
    marks: timeline.marks.map((mark, i) => ({
      ...mark,
      position: round(mark.position + effects.marks[i] * by),
    })),
  };
}

/**
 * Where each bar is, by bar `id`. A bar never leaves its lane, whatever its times: a lane in
 * which bars overlap opens up, and they are below each other in it until they no longer overlap.
 */
export interface Lanes {
  readonly lane: readonly number[];
  /** The row within the lane: 0, unless it overlaps another bar there */
  readonly sub: readonly number[];
}

/** The lanes the language server packed the bars into: no overlaps. */
export function packedLanes(timeline: GanttTimeline): Lanes {
  const lane: number[] = [];
  for (const bar of timeline.bars) lane[bar.id] = bar.lane;
  return { lane, sub: lane.map(() => 0) };
}

/** The row of each bar in the drawing, by bar `id`: every lane as high as it has to be. */
export function rowsOf({ lane, sub }: Lanes): number[] {
  const heights: number[] = [];
  lane.forEach((at, id) => {
    heights[at] = Math.max(heights[at] ?? 1, sub[id] + 1);
  });
  const tops: number[] = [];
  let top = 0;
  for (let at = 0; at < heights.length; at++) {
    tops[at] = top;
    top += heights[at] ?? 1;
  }
  return lane.map((at, id) => tops[at] + sub[id]);
}

/**
 * The lanes after a change of times. Every bar stays where it is if there is room: what is
 * dragged (`first`) before the rest, and what did not move (since `before`) before what did.
 * With the times of `before` nothing changes, so what is dragged back finds everything as it was.
 */
export function settle(
  timeline: GanttTimeline,
  before: GanttTimeline,
  lanes: Lanes,
  first?: number
): Lanes {
  const old = new Map(before.bars.map(bar => [bar.id, bar]));
  const rank = (bar: GanttBar) => {
    if (bar.id === first) return 0;
    const was = old.get(bar.id);
    return was && was.start === bar.start && was.end === bar.end ? 1 : 2;
  };
  const order = [...timeline.bars].sort((a, b) => rank(a) - rank(b) || a.start - b.start);
  const inLane: GanttBar[][] = [];
  for (const bar of order) {
    const lane = lanes.lane[bar.id];
    inLane[lane] = [...(inLane[lane] ?? []), bar];
  }
  const sub = lanes.sub.slice();
  for (const bars of inLane) {
    const placed: GanttBar[] = [];
    for (const bar of bars ?? []) {
      // One row more than there are bars in the way is always enough
      const most = bars.filter(other => other !== bar && overlap(bar, other)).length;
      const own = Math.min(lanes.sub[bar.id], most);
      const isFree = (row: number) =>
        !placed.some(other => sub[other.id] === row && overlap(bar, other));
      let away = 0;
      let row: number | undefined;
      while (row === undefined) {
        row = [own + away, own - away].find(at => at >= 0 && at <= most && isFree(at));
        away++;
      }
      sub[bar.id] = row;
      placed.push(bar);
    }
  }
  return { lane: lanes.lane, sub };
}

const overlap = (a: GanttBar, b: GanttBar) => a.start < b.end - 0.0005 && b.start < a.end - 0.0005;
