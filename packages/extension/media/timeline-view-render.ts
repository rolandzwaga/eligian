/**
 * Rendering of the "Eligian Timeline" view (audit idea #20, phase 2): one
 * swimlane per timeline, a bar per event, a time axis and the preview's
 * playhead. Pure (data in, HTML out), so it is tested without a webview.
 */
import type { GanttBar, GanttRoute, GanttTimeline } from '@eligian/language';

/** Height of one lane in pixels. */
export const LANE_HEIGHT = 22;

/** Height of a bar in it. */
const BAR_HEIGHT = 18;

/** The preview's position, when it plays this document. */
export interface Playhead {
  readonly timelineUri: string;
  readonly position: number;
}

export const seconds = (n: number) => `${Math.round(n * 1000) / 1000}s`;

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A step for the axis ticks that gives at most ~10 ticks over `duration`. */
export function tickStep(duration: number): number {
  const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
  return steps.find(step => duration / step <= 10) ?? 3600;
}

/** How the view shows a timeline: what a drag leaves alone. */
export interface Shown {
  /** The row of each bar, by bar `id`; default the server's packing */
  readonly rows?: readonly number[];
  /** The seconds that fit the width; default all of them. More than that scrolls */
  readonly scale?: number;
}

/** The scale after a step of the wheel: up zooms in, to 1 s, or a hundredth of a long timeline. */
export function zoomed(scale: number, wheel: number, end: number): number | undefined {
  const next = scale * 1.2 ** Math.sign(wheel);
  return next >= end ? undefined : Math.max(next, Math.min(end, Math.max(1, end / 100)));
}

/** When what a bar starts is over, if that is after its end: a long animation goes on. */
export const goesOnUntil = ({ start, end, busy = 0, open }: GanttBar): number | undefined =>
  !open && start + busy > end + 0.0005 ? start + busy : undefined;

/** The last time a timeline shows: its duration, or what lies past it. */
export const lastTime = (timeline: GanttTimeline): number =>
  Math.max(
    timeline.duration,
    ...timeline.bars.map(bar => goesOnUntil(bar) ?? bar.end),
    ...[...timeline.routes, ...timeline.marks].map(at => at.position)
  );

/** A time as a percentage of the width, which shows `scale` seconds; past it is over 100. */
export const percent = (value: number, scale: number) =>
  scale > 0 ? Math.max(0, (value / scale) * 100) : 0;

/** What dragging this bar does, for its tooltip. */
function dragHint({ kind, drag, open }: GanttBar): string {
  if (!drag.includes('move')) return 'Drag the end: change its length';
  const move =
    kind === 'stagger'
      ? 'Drag: move all items'
      : kind === 'sequence'
        ? 'Drag: move, with the items after it'
        : 'Drag: move';
  if (!drag.includes('end')) return move;
  return open ? `${move} · Drag the right edge: give it an end` : `${move} · Drag an edge: resize`;
}

/** One of a timeline's bars, routes and marks is a stop of the Tab key: the script picks it. */
const focusable = (tooltip: string) =>
  `title="${escapeHtml(tooltip)}" aria-label="${escapeHtml(tooltip.split('\n')[0])}" role="button" tabindex="-1"`;

function barHtml(bar: GanttBar, timeline: number, row: number, duration: number): string {
  const until = goesOnUntil(bar);
  const left = percent(bar.start, duration);
  const width = Math.max(percent(bar.end, duration) - left, 0);
  // An open range (`at 5s..`) is drawn to the timeline's end and runs until the timeline is left
  const range = bar.open
    ? `${seconds(bar.start)}.. (open: until the timeline is left)`
    : `${seconds(bar.start)}..${seconds(bar.end)}`;
  const tooltip = `${bar.label} · ${range}${bar.detail ? `\n${bar.detail}` : ''}${until === undefined ? '' : `\nIts steps take ${seconds(bar.busy ?? 0)}: they go on until ${seconds(until)}, after its end`}\nClick: go to source · Double-click: preview from ${seconds(bar.start)}\n${dragHint(bar)}`;
  const edges = (['start', 'end'] as const).filter(edge => bar.drag.includes(edge));
  return `<div class="bar kind-${bar.kind}${bar.open ? ' open' : ''}${edges.map(edge => ` can-${edge}`).join('')}" style="left:${left}%;width:${width}%;top:${row * LANE_HEIGHT}px" data-timeline="${timeline}" data-bar="${bar.id}" ${focusable(tooltip)}><span>${escapeHtml(bar.label)}</span></div>`;
}

/** What goes on after the end of a bar: a line under its lane, where no other bar is. */
function tailHtml(bar: GanttBar, row: number, scale: number): string {
  if (!bar.busy) return '';
  const { left, width, top } = tailStyle(bar, row, scale);
  return `<div class="tail kind-${bar.kind}" data-tail="${bar.id}" style="left:${left};width:${width};top:${top}"></div>`;
}

/** Where that line is; without a width when nothing goes on. */
export function tailStyle(bar: GanttBar, row: number, scale: number) {
  const until = goesOnUntil(bar) ?? bar.end;
  return {
    left: `${percent(bar.end, scale)}%`,
    width: `${percent(until - bar.end, scale)}%`,
    top: `${row * LANE_HEIGHT + BAR_HEIGHT}px`,
  };
}

function axisHtml(duration: number, scale: number): string {
  if (duration <= 0) return '';
  const step = tickStep(scale);
  const ticks: string[] = [];
  for (let time = 0; time <= Math.max(duration, scale) + 1e-9; time += step) {
    ticks.push(
      `<span class="tick" style="left:${percent(time, scale)}%">${seconds(Math.round(time * 1000) / 1000)}</span>`
    );
  }
  return `<div class="axis">${ticks.join('')}</div>`;
}

/** Whether a route or mark is past the end of the timeline: an error in the source. */
export const isOutside = (position: number, { lastPosition }: GanttTimeline): boolean =>
  lastPosition !== undefined && position > lastPosition + 0.0005;

/** The class and a line of the tooltip for a route or mark past the end. */
const outside = (at: GanttRoute, timeline: GanttTimeline) =>
  isOutside(at.position, timeline)
    ? {
        name: ' outside',
        note: `Outside the timeline, which ends at ${seconds(timeline.lastPosition ?? 0)}\n`,
      }
    : { name: '', note: '' };

function routeHtml(
  route: GanttRoute,
  timeline: number,
  index: number,
  axisEnd: number,
  { name, note }: ReturnType<typeof outside>
): string {
  const tooltip = `route "${route.name}" · ${seconds(route.position)}\n${note}Click: go to source · Double-click: preview from ${seconds(route.position)}\nDrag: move`;
  return `<div class="route${name}" style="left:${percent(route.position, axisEnd)}%" data-timeline="${timeline}" data-route="${index}" ${focusable(tooltip)}><span>${escapeHtml(route.name)}</span></div>`;
}

function markHtml(
  mark: GanttRoute,
  timeline: number,
  index: number,
  axisEnd: number,
  { name, note }: ReturnType<typeof outside>
): string {
  const tooltip = `mark ${mark.name} · ${seconds(mark.position)}\n${note}Click: go to source · Double-click: preview from ${seconds(mark.position)}\nDrag: move`;
  return `<div class="route mark${name}" style="left:${percent(mark.position, axisEnd)}%" data-timeline="${timeline}" data-mark="${index}" ${focusable(tooltip)}><span>${escapeHtml(mark.name)}</span></div>`;
}

function timelineHtml(
  timeline: GanttTimeline,
  index: number,
  playhead: Playhead | undefined,
  shown: Shown = {}
): string {
  const hasRoutes = timeline.routes.length + timeline.marks.length > 0;
  const end = lastTime(timeline);
  const scale = shown.scale ?? end;
  const rowOf = (bar: GanttBar) => shown.rows?.[bar.id] ?? bar.lane;
  const rows = Math.max(1, ...timeline.bars.map(bar => rowOf(bar) + 1));
  const meta = [
    timeline.provider,
    ...(timeline.duration > 0
      ? [`0s..${seconds(timeline.duration)}`]
      : hasRoutes
        ? []
        : ['no timed events']),
    ...timeline.lifecycle.map(kind => `on ${kind}`),
    ...(timeline.unresolved > 0
      ? [
          `${timeline.unresolved} event${timeline.unresolved === 1 ? '' : 's'} timed at runtime (not shown)`,
        ]
      : []),
  ].join(' · ');
  const header = `<div class="header"><a class="name" href="#" data-timeline="${index}" title="Go to the timeline">timeline "${escapeHtml(timeline.name)}"</a><span class="meta">${escapeHtml(meta)}</span>${scale === end ? '' : `<a class="fit" href="#" data-fit="${index}" title="Show the whole timeline in the width of the view">Fit</a>`}</div>`;
  if (!hasRoutes && (timeline.duration <= 0 || timeline.bars.length === 0)) {
    return `<section class="timeline">${header}</section>`;
  }
  const bars = timeline.bars
    .map(bar => barHtml(bar, index, rowOf(bar), scale) + tailHtml(bar, rowOf(bar), scale))
    .join('');
  const routes = timeline.routes
    .map((route, i) => routeHtml(route, index, i, scale, outside(route, timeline)))
    .join('');
  const marks = timeline.marks
    .map((mark, i) => markHtml(mark, index, i, scale, outside(mark, timeline)))
    .join('');
  const head =
    playhead && playhead.timelineUri === timeline.uri
      ? `<div class="playhead" style="left:${percent(playhead.position, scale)}%" title="Preview at ${seconds(playhead.position)}"></div>`
      : '';
  return `<section class="timeline">${header}<div class="track"><div class="canvas">${axisHtml(end, scale)}<div class="lanes" data-uri="${escapeHtml(timeline.uri)}" data-duration="${scale}" style="height:${rows * LANE_HEIGHT}px">${bars}${routes}${marks}${head}<div class="room" style="left:${percent(end, scale)}%"></div></div></div></div></section>`;
}

/**
 * The playhead's position in a timeline's lanes: a percentage, or undefined
 * when the preview plays another timeline (or nothing).
 */
export function playheadPercent(
  lanes: { uri: string; duration: number },
  playhead: Playhead | undefined
): number | undefined {
  if (!playhead || playhead.timelineUri !== lanes.uri || lanes.duration <= 0) return undefined;
  return percent(playhead.position, lanes.duration);
}

/** The view's body for the timelines of one document. */
export function renderTimelines(
  fileName: string,
  timelines: readonly GanttTimeline[],
  playhead?: Playhead,
  shown: readonly Shown[] = []
): string {
  if (timelines.length === 0) {
    return `<p class="empty">${escapeHtml(fileName)} has no timelines.</p>`;
  }
  return `<p class="file">${escapeHtml(fileName)}</p>${timelines.map((t, i) => timelineHtml(t, i, playhead, shown[i])).join('')}`;
}
