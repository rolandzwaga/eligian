/**
 * Webview script of the "Eligian Timeline" view (audit idea #20, phase 2).
 *
 * Messages from the extension:
 * - `{ type: 'update', documentUri, version, fileName, timelines, playhead?, isDropped? }`: draw the
 *   timelines; `isDropped` when they are the answer to an `edit`
 * - `{ type: 'empty', message }`: nothing to show (no .eligian editor)
 * - `{ type: 'playhead', playhead }`: move the preview's playhead (or hide it)
 * - `{ type: 'grabbed', press, effects }`: what moves along with the drag of that press
 *
 * Messages to the extension:
 * - `{ type: 'reveal', range, stay }`: a bar, route marker or timeline name was clicked, or Enter was
 *   pressed on it; `stay` when this view keeps the focus
 * - `{ type: 'preview', timelineUri, seconds }`: a bar or route marker was double-clicked
 * - `{ type: 'grab', press, version, grab }`: the button went down on a bar, route or mark
 * - `{ type: 'edit', version, grab, by }`: it was dropped `by` seconds further
 * - `{ type: 'undo' | 'redo' }`: Ctrl + Z, Ctrl + Y: the view has the focus, the source the undo steps
 * - `{ type: 'ready' }`: the script runs (the extension then sends an update)
 */
import type { GanttDrag, GanttTimeline, TimelineEffects, TimelineGrab } from '@eligian/language';
import {
  type Arrow,
  CLICK_PIXELS,
  dragBy,
  dragged,
  grabbed,
  type KeyStep,
  type Lanes,
  nameOffsets,
  neighbour,
  packedLanes,
  rowsOf,
  settle,
  stepBy,
} from './timeline-view-drag.js';
import {
  escapeHtml,
  isOutside,
  LANE_HEIGHT,
  lastTime,
  type Playhead,
  percent,
  playheadPercent,
  renderTimelines,
  seconds as secondsText,
  tailStyle,
  zoomed,
} from './timeline-view-render.js';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

type Update = {
  type: 'update';
  documentUri: string;
  version: number;
  fileName: string;
  timelines: GanttTimeline[];
  playhead?: Playhead;
  isDropped?: boolean;
};
type Message =
  | Update
  | { type: 'empty'; message: string }
  | { type: 'playhead'; playhead?: Playhead }
  | { type: 'grabbed'; press: number; effects: TimelineEffects | null };

const vscode = acquireVsCodeApi();
const root = document.getElementById('root') as HTMLElement;
/** What is drawn */
let drawn: Update | undefined;
let playhead: Playhead | undefined;
/** Lanes, and the scale once a drag or the wheel has set it, by index of the timeline */
let shown: { lanes: Lanes; scale?: number }[] = [];
const timelineAt = (index: number) => drawn?.timelines[index];

window.addEventListener('message', (event: MessageEvent<Message>) => {
  const message = event.data;
  if (message.type === 'playhead') {
    playhead = message.playhead;
    movePlayhead(playhead);
  } else if (message.type === 'grabbed') {
    if (dragging?.press !== message.press) return;
    if (message.effects) {
      dragging.effects = message.effects;
      drag();
      if (dragging.released) drop();
    } else endDrag();
  } else if (dragging) {
    // A redraw would take the bar from under the pointer: after the drag
    held = message;
  } else receive(message);
});

function receive(message: Update | Extract<Message, { type: 'empty' }>): void {
  if (message.type === 'empty') {
    drawn = undefined;
    dropped = false;
    waiting = undefined;
    heldKeys = [];
    keysHelp();
    root.innerHTML = `<p class="empty">${escapeHtml(message.message)}</p>`;
    return;
  }
  // Still from before the drop: it would put the bar back for a moment
  if (dropped && !message.isDropped && drawn?.documentUri === message.documentUri) return;
  playhead = message.playhead;
  // The last drawing of the same document
  const before = drawn?.documentUri === message.documentUri ? drawn : undefined;
  const isSame =
    before !== undefined && JSON.stringify(before.timelines) === JSON.stringify(message.timelines);
  drawn = message;
  // Every validation sends one: draw again only when something is different
  if (isSame && !dropped) {
    movePlayhead(playhead);
    return;
  }
  dropped = false;
  shown = message.timelines.map((timeline, i) => {
    const was = before?.timelines[i];
    return was && hasSameBars(was, timeline)
      ? { ...shown[i], lanes: settle(timeline, was, shown[i].lanes) }
      : { lanes: packedLanes(timeline) };
  });
  draw();
  resume();
}

/** Whether only times differ, so that a bar's `id` is the same bar. */
const hasSameBars = (a: GanttTimeline, b: GanttTimeline): boolean => {
  const kinds = (timeline: GanttTimeline) =>
    [...timeline.bars]
      .sort((x, y) => x.id - y.id)
      .map(bar => bar.kind)
      .join();
  return a.name === b.name && kinds(a) === kinds(b);
};

function draw(): void {
  if (!drawn) return;
  const focused = focusedItem() ?? refocus;
  const tracks = () => Array.from(root.querySelectorAll<HTMLElement>('.timeline'));
  const scrolled = tracks().map(section => section.querySelector('.track')?.scrollLeft ?? 0);
  root.innerHTML = renderTimelines(
    drawn.fileName,
    drawn.timelines,
    playhead,
    shown.map(({ lanes, scale }) => ({ rows: rowsOf(lanes), scale }))
  );
  tracks().forEach((section, i) => {
    const track = section.querySelector('.track');
    if (track && scrolled[i]) track.scrollLeft = scrolled[i];
  });
  placeNames();
  setStops();
  if (focused) focusItem(focused);
}

/** Put the names of routes and marks where each can be seen and taken. */
function placeNames(first?: HTMLElement): void {
  for (const track of Array.from(root.querySelectorAll<HTMLElement>('.track'))) {
    const lines = Array.from(track.querySelectorAll<HTMLElement>('.route'));
    if (lines.length === 0) continue;
    const { left, right } = track.getBoundingClientRect();
    const names = lines.map(line => ({
      at: line.getBoundingClientRect().left,
      width: line.querySelector('span')?.getBoundingClientRect().width ?? 0,
    }));
    const own = first ? lines.indexOf(first) : -1;
    nameOffsets(names, left, right, own).forEach((offset, i) => {
      const name = lines[i].querySelector('span');
      if (name) name.style.transform = offset === 0 ? '' : `translateX(${offset}px)`;
    });
  }
}
// Scrolling and the size of the view change what is visible
root.addEventListener('scroll', () => placeNames(dragging?.element), true);
window.addEventListener('resize', () => placeNames(dragging?.element));

/** Move (or add, or remove) the playhead line in each timeline's lanes. */
function movePlayhead(playhead: Playhead | undefined): void {
  for (const lanes of Array.from(root.querySelectorAll<HTMLElement>('.lanes'))) {
    const at = playheadPercent(
      { uri: lanes.dataset.uri ?? '', duration: Number(lanes.dataset.duration) },
      playhead
    );
    let line = lanes.querySelector<HTMLElement>('.playhead');
    if (at === undefined) {
      line?.remove();
      continue;
    }
    if (!line) {
      line = document.createElement('div');
      line.className = 'playhead';
      lanes.appendChild(line);
    }
    line.style.left = `${at}%`;
  }
}

/** The bar, route marker or timeline name an event happened on. */
function target(on: EventTarget | null) {
  const element = (on as Partial<HTMLElement> | null)?.closest?.<HTMLElement>('[data-timeline]');
  const index = Number(element?.dataset.timeline);
  const timeline = timelineAt(index);
  if (!element || !timeline) return undefined;
  for (const kind of ['bar', 'route', 'mark'] as const) {
    const id = element.dataset[kind];
    if (id === undefined) continue;
    const bar = kind === 'bar' ? timeline.bars.find(b => b.id === Number(id)) : undefined;
    const at = kind === 'bar' ? undefined : timeline[`${kind}s`][Number(id)];
    return { element, index, timeline, kind, id: Number(id), bar, at };
  }
  return { element, index, timeline };
}

root.addEventListener('click', event => {
  const fit = (event.target as HTMLElement).closest<HTMLElement>('[data-fit]')?.dataset.fit;
  if (fit !== undefined) {
    event.preventDefault();
    shown[Number(fit)].scale = undefined;
    draw();
    return;
  }
  const hit = target(event.target);
  if (!hit) return;
  event.preventDefault();
  // The click that ends a drag is not one
  if (wasDragged) return;
  // A bar keeps the focus, for the keys; the name of a timeline is a link to the source
  const { range } = hit.bar ?? hit.at ?? hit.timeline;
  vscode.postMessage({ type: 'reveal', range, stay: hit.kind !== undefined });
});

// Ctrl + wheel (a pinch on a trackpad): zoom, and keep the time under the pointer there
root.addEventListener(
  'wheel',
  event => {
    const section = (event.target as HTMLElement).closest<HTMLElement>('.timeline');
    const lanes = section?.querySelector<HTMLElement>('.lanes');
    if (!event.ctrlKey || !section || !lanes) return;
    event.preventDefault();
    const index = Array.from(root.querySelectorAll('.timeline')).indexOf(section);
    const timeline = timelineAt(index);
    if (!timeline || dragging || dropped || event.deltaY === 0) return;
    const { left, width } = lanes.getBoundingClientRect();
    const x = event.clientX - left;
    const scale = Number(lanes.dataset.duration);
    const time = (x / width) * scale;
    const next = zoomed(scale, event.deltaY, lastTime(timeline));
    shown[index].scale = next;
    draw();
    const track = root.querySelectorAll('.timeline')[index].querySelector('.track');
    if (track) track.scrollLeft += (time / (next ?? lastTime(timeline))) * width - x;
  },
  { passive: false }
);

root.addEventListener('dblclick', event => {
  const hit = target(event.target);
  const seconds = hit?.bar?.start ?? hit?.at?.position;
  if (!hit || seconds === undefined || wasDragged) return;
  vscode.postMessage({ type: 'preview', timelineUri: hit.timeline.uri, seconds });
});

// ---------------------------------------------------------------- dragging

/** A press on a bar, route or mark; a drag once the pointer has moved a little. */
interface Drag {
  readonly press: number;
  readonly grab: TimelineGrab;
  readonly timeline: GanttTimeline;
  readonly from: Lanes;
  readonly element: HTMLElement;
  readonly lanes: HTMLElement;
  readonly track: HTMLElement;
  readonly start: number;
  readonly end?: number;
  readonly fromX: number;
  readonly fromScroll: number;
  readonly scale: number;
  readonly secondsPerPixel: number;
  x: number;
  free: boolean;
  /** Taken with the keyboard: the arrow keys that are not drawn yet */
  readonly keys?: { direction: 1 | -1; size: KeyStep }[];
  /** Dropped before the answer to the press came */
  released?: boolean;
  /** What moves along: from the language server, a few milliseconds after the press */
  effects?: TimelineEffects;
  /** Where it is drawn now */
  at?: { by: number; lanes: Lanes };
}

let dragging: Drag | undefined;
let presses = 0;
/** An update that came during a drag */
let held: Update | Extract<Message, { type: 'empty' }> | undefined;
/** Dropped, and the edited source is not back yet */
let dropped = false;
/**
 * A press in that time: it starts when the source is back. In a large program that can take half a
 * second after another edit, and a press that does nothing looks broken.
 */
let waiting:
  | { x: number; y: number; toX: number; pointerId: number; free: boolean; released: boolean }
  | undefined;
/** The click that follows a drag is not one */
let wasDragged = false;

/** What the pointer would drag here. */
function dragAt(on: EventTarget | null, x: number) {
  const hit = target(on);
  if (hit?.kind === undefined) return undefined;
  const box = hit.element.getBoundingClientRect();
  const drag = hit.bar ? grabbed(x - box.left, box.width, hit.bar.drag) : 'move';
  return drag && { ...hit, drag };
}

root.addEventListener('pointerdown', event => {
  wasDragged = false;
  keysHelp();
  // The release of the drag before this one was missed: that one is over
  if (dragging) drop();
  if (dragging || event.button !== 0) return;
  const { clientX: x, clientY: y, pointerId, altKey: free } = event;
  if (dropped) waiting = { x, y, toX: x, pointerId, free, released: false };
  else {
    const element = take(event.target, x, free);
    if (element) element.setPointerCapture(pointerId);
    else refused = { bar: target(event.target)?.element, x };
  }
});

/** A press on a bar that cannot be dragged there: moving it says why nothing happens. */
let refused: { bar: HTMLElement | undefined; x: number; note?: HTMLElement } | undefined;

function refuse(event: PointerEvent): void {
  if (!refused) return;
  const { bar, x, note: said } = refused;
  if (event.buttons === 0 || !bar?.classList.contains('bar')) {
    said?.remove();
    refused = undefined;
  } else if (!said && Math.abs(event.clientX - x) >= CLICK_PIXELS) {
    // Only the first item of a sequence is like this
    refused.note = note(
      bar,
      'The first item starts where the sequence starts. Drag its right edge.'
    );
    wasDragged = true;
  }
}

/** Say something next to a bar or a name. */
function note(at: HTMLElement, content: string): HTMLElement {
  const text = document.createElement('div');
  text.className = 'readout';
  text.textContent = content;
  text.style.top = at.style.top;
  text.style.left = `calc(${at.style.left} + ${at.offsetWidth + 6}px)`;
  at.parentElement?.appendChild(text);
  return text;
}
window.addEventListener('pointerup', refuse);

/** Start on the press that came while the source was on its way. */
function resume(): void {
  const press = waiting;
  waiting = undefined;
  if (!press) {
    resumeKeys();
    return;
  }
  const { x, y, toX, pointerId, free, released } = press;
  const element = take(document.elementFromPoint(x, y), x, free);
  if (!element || !dragging) return;
  dragging.x = toX;
  if (released) dragging.released = true;
  else element.setPointerCapture(pointerId);
}

/** Take what is at `x`: ask what moves along. The element that has it, if there is one. */
function take(on: EventTarget | null, x: number, free: boolean): HTMLElement | undefined {
  const hit = dragAt(on, x);
  return hit && takeHit(hit, x, free) ? hit.element : undefined;
}

function takeHit(
  hit: NonNullable<ReturnType<typeof dragAt>>,
  x: number,
  free: boolean,
  keys?: Drag['keys']
): boolean {
  const lanes = hit.element.closest<HTMLElement>('.lanes');
  const track = hit.element.closest<HTMLElement>('.track');
  if (!lanes || !track || !drawn) return false;
  const { timeline, index, bar, element } = hit;
  const scale = Number(lanes.dataset.duration);
  const width = lanes.getBoundingClientRect().width;
  if (width <= 0 || scale <= 0) return false;
  dragging = {
    press: ++presses,
    grab: { timeline: index, kind: hit.kind, id: hit.id, drag: hit.drag },
    timeline,
    from: shown[index].lanes,
    element,
    lanes,
    track,
    start: bar?.start ?? hit.at?.position ?? 0,
    ...(bar && (!bar.open || hit.drag === 'end') ? { end: bar.end } : {}),
    fromX: x,
    fromScroll: track.scrollLeft,
    scale,
    secondsPerPixel: scale / width,
    x,
    free,
    ...(keys ? { keys } : {}),
  };
  const { press, grab } = dragging;
  // At once: it has to be clear which bar this is, and which edge
  element.classList.add('dragged', `by-${grab.drag}`);
  vscode.postMessage({ type: 'grab', press, version: drawn.version, grab });
  return true;
}

window.addEventListener('pointermove', event => {
  if (waiting) {
    if (event.buttons === 0) waiting.released = true;
    if (waiting.released) return;
    waiting.toX = event.clientX;
    waiting.free = event.altKey;
    if (Math.abs(waiting.toX - waiting.x) >= CLICK_PIXELS) wasDragged = true;
    return;
  }
  refuse(event);
  if (!dragging) {
    const element = (event.target as Partial<HTMLElement>).closest?.<HTMLElement>('.bar');
    const edge = element && dragAt(element, event.clientX)?.drag;
    if (element) element.style.cursor = edge === 'start' || edge === 'end' ? 'ew-resize' : '';
    return;
  }
  if (dragging.released || dragging.keys) return;
  // Released where this view could not see it: it stays where it was last drawn
  if (event.buttons === 0) {
    drop();
    return;
  }
  dragging.x = event.clientX;
  dragging.free = event.altKey;
  scrollAtEdge(dragging);
  drag();
});
window.addEventListener('pointerup', () => {
  if (waiting) waiting.released = true;
  else if (!dragging?.keys) drop();
});
const cancel = () => {
  waiting = undefined;
  heldKeys = [];
  endDrag();
};
window.addEventListener('pointercancel', cancel);
window.addEventListener('keydown', event => {
  if (event.key === 'Escape') cancel();
});

/** Put everything where the pointer, or the arrow keys, have it now. */
function drag(): void {
  if (!dragging) return;
  const { effects, track, timeline, grab, fromX, fromScroll, x, secondsPerPixel, keys } = dragging;
  const pixels = x - fromX + track.scrollLeft - fromScroll;
  if (!keys) {
    if (!dragging.at && Math.abs(pixels) < CLICK_PIXELS) return;
    wasDragged = true;
  }
  if (!effects) return;
  const { start, end, free, from } = dragging;
  const what = { start, end, drag: grab.drag, isPosition: grab.kind !== 'bar' };
  const context = {
    timeline,
    effects,
    secondsPerPixel,
    playhead: playhead?.timelineUri === timeline.uri ? playhead.position : undefined,
  };
  const { by, snapped } = keys
    ? {
        by: keys
          .splice(0)
          .reduce(
            (far, { direction, size }) => stepBy(what, far, direction, size, context),
            dragging.at?.by ?? 0
          ),
      }
    : dragBy(what, pixels, context, free);
  const now = dragged(timeline, effects, by);
  const first = grab.kind === 'bar' ? grab.id : undefined;
  dragging.at = { by, lanes: settle(now, timeline, from, first) };
  place(dragging, now, rowsOf(dragging.at.lanes));
  if (keys) keepInSight(dragging, by);
  readout(dragging, by, snapped);
}

/** Move the drawn bars, routes and marks to where `now` has them. */
function place(
  { lanes, scale, effects, element: own }: Drag,
  now: GanttTimeline,
  rows: number[]
): void {
  const left = (time: number) => `${percent(time, scale)}%`;
  for (const bar of now.bars) {
    const element = lanes.querySelector<HTMLElement>(`[data-bar="${bar.id}"]`);
    if (!element) continue;
    element.style.left = left(bar.start);
    element.style.width = left(bar.end - bar.start);
    element.style.top = `${rows[bar.id] * LANE_HEIGHT}px`;
    element.classList.toggle('open', bar.open === true);
    const tail = lanes.querySelector<HTMLElement>(`[data-tail="${bar.id}"]`);
    if (tail) Object.assign(tail.style, tailStyle(bar, rows[bar.id], scale));
    const moves = effects?.bars[bar.id];
    element.classList.toggle('along', moves !== undefined && (moves.start || moves.end) !== 0);
  }
  for (const kind of ['route', 'mark'] as const) {
    now[`${kind}s`].forEach((at, i) => {
      const element = lanes.querySelector<HTMLElement>(`[data-${kind}="${i}"]`);
      if (!element) return;
      element.style.left = left(at.position);
      element.classList.toggle('outside', isOutside(at.position, now));
    });
  }
  placeNames(own);
  lanes.style.height = `${Math.max(1, ...now.bars.map(bar => rows[bar.id] + 1)) * LANE_HEIGHT}px`;
}

/** The times under the pointer, and a line at what an edge snapped to. */
function readout(drag: Drag, by: number, snapped?: number): void {
  const { lanes, track, element, grab, scale } = drag;
  document.body.classList.add('dragging');
  document.body.classList.toggle('moving', grab.drag === 'move');
  document.body.classList.toggle('keys', drag.keys !== undefined);
  const extra = (className: string) => {
    const found = lanes.querySelector<HTMLElement>(`.${className}`);
    if (found) return found;
    const created = document.createElement('div');
    created.className = className;
    lanes.appendChild(created);
    return created;
  };
  const start = drag.start + (grab.drag === 'end' ? 0 : by);
  const end = drag.end === undefined ? undefined : drag.end + (grab.drag === 'start' ? 0 : by);
  const text = extra('readout');
  text.textContent = [
    end === undefined
      ? secondsText(start)
      : `${secondsText(start)}..${secondsText(end)} (${secondsText(end - start)})`,
    `${by < 0 ? '−' : '+'}${secondsText(Math.abs(by))}`,
  ].join('  ');
  if (drag.keys) say(text.textContent);
  text.style.top = `${Number.parseFloat(element.style.top || '0') - LANE_HEIGHT + 2}px`;
  // At the edge that moves, inside what is visible
  const pixels = ((grab.drag === 'end' ? (end ?? start) : start) / scale) * lanes.clientWidth;
  const last = track.scrollLeft + track.clientWidth - text.offsetWidth - 4;
  text.style.left = `${Math.max(track.scrollLeft, Math.min(pixels, last))}px`;
  if (snapped === undefined) lanes.querySelector('.snap')?.remove();
  else extra('snap').style.left = `${percent(snapped, scale)}%`;
  // A bar that gave way to a lower row stays in sight
  const { bottom } = element.getBoundingClientRect();
  if (bottom > window.innerHeight) window.scrollBy(0, bottom - window.innerHeight + 4);
}

/**
 * With the pointer moving at the side of the timeline, scroll on in that direction. Only while it
 * moves: a release outside the view can be missed, and nothing may go on by itself then.
 */
function scrollAtEdge({ at, track, x }: Drag): void {
  if (!at) return;
  const { left, right } = track.getBoundingClientRect();
  if (x > right - 16) track.scrollLeft += 20;
  else if (x < left + 16) track.scrollLeft -= 20;
}

/** The end of a drag: leave everything where it is drawn, and have the source follow. */
function drop(): void {
  if (dragging && !dragging.effects && (wasDragged || dragging.keys)) {
    dragging.released = true;
    return;
  }
  if (!dragging?.at || dragging.at.by === 0 || !drawn) {
    endDrag();
    return;
  }
  const { at, grab, scale } = dragging;
  shown[grab.timeline] = { lanes: at.lanes, scale };
  dropped = true;
  vscode.postMessage({ type: 'edit', version: drawn.version, grab, by: at.by });
  stopDrag(dragging);
}

/** The end of a press or a drag without a change. */
function endDrag(): void {
  if (!dragging) return;
  const { at } = dragging;
  stopDrag(dragging);
  if (at) draw();
  if (!dropped) resumeKeys();
}

function stopDrag({ lanes, element }: Drag): void {
  dragging = undefined;
  document.body.classList.remove('dragging', 'moving', 'keys');
  element.classList.remove('dragged', 'by-move', 'by-start', 'by-end');
  for (const bar of Array.from(lanes.querySelectorAll('.along'))) bar.classList.remove('along');
  for (const extra of Array.from(lanes.querySelectorAll('.readout, .snap'))) extra.remove();
  const message = held;
  held = undefined;
  if (message && !dropped) receive(message);
  keysHelp();
}

// ---------------------------------------------------------------- keyboard

/** A bar, route or mark, also after the timelines were drawn again. */
type Item = { timeline: string; kind: 'bar' | 'route' | 'mark'; id: string };

/** Per timeline the item that Tab goes to: the one that last had the focus */
const stops = new Map<string, Item>();
/** The item to give the focus when the view has it again */
let refocus: Item | undefined;
/** Keys that came while the source was on its way, as with {@link waiting} */
let heldKeys: KeyboardEvent[] = [];
/** Why a key did nothing */
let keyNote: HTMLElement | undefined;

/** What the keys do now, at the bottom of the view; and what a screen reader says. */
const help = document.createElement('div');
help.className = 'help';
help.hidden = true;
const live = document.createElement('div');
live.className = 'live';
live.setAttribute('aria-live', 'polite');
document.body.append(help, live);
const say = (text: string) => {
  live.textContent = text;
};

function keysHelp(): void {
  help.hidden = dragging ? !dragging.keys : !focusedItem();
  help.textContent = dragging
    ? '← → move · Shift: ten steps · Ctrl: 0.01s · Space: let go · Esc: put back'
    : 'Space: take it · S, E: take its start, its end · Arrows: go to another · Enter: source';
}

const itemOf = (on: EventTarget | null): Item | undefined => {
  const hit = target(on);
  return hit?.kind && { timeline: String(hit.index), kind: hit.kind, id: String(hit.id) };
};
const focusedItem = () => itemOf(document.activeElement);
const elementOf = ({ timeline, kind, id }: Item) =>
  root.querySelector<HTMLElement>(`[data-timeline="${timeline}"][data-${kind}="${id}"]`);

/** Only when the view has the focus: anything else would take it from the editor. */
function focusItem(item: Item): void {
  refocus = document.hasFocus() ? undefined : item;
  // Without scrolling: a click that gives the view the focus must hit what it was aimed at
  if (!refocus) elementOf(item)?.focus({ preventScroll: true });
}
window.addEventListener('focus', () => {
  if (refocus) focusItem(refocus);
});
/** What lost the focus just now. VS Code takes it from the element before it takes it from the view */
let left: Item | undefined;
window.addEventListener('blur', () => {
  refocus = left ?? refocus;
});

/** Tab stops once in every timeline. */
function setStops(): void {
  for (const section of Array.from(root.querySelectorAll<HTMLElement>('.timeline'))) {
    const items = Array.from(section.querySelectorAll<HTMLElement>('.bar, .route'));
    if (items.length === 0) continue;
    const last = stops.get(items[0].dataset.timeline ?? '');
    const stop = (last && elementOf(last)) ?? items[0];
    for (const item of items) item.tabIndex = item === stop ? 0 : -1;
  }
}

root.addEventListener('focusin', event => {
  refocus = undefined;
  const item = itemOf(event.target);
  if (item) stops.set(item.timeline, item);
  setStops();
  keysHelp();
});
root.addEventListener('focusout', event => {
  keyNote?.remove();
  left = itemOf(event.target);
  setTimeout(() => {
    left = undefined;
  }, 0);
  // As a release of the button: it stays where it is drawn
  if (dragging?.keys && !dragging.released) drop();
  keysHelp();
});

const STEPS: Record<string, 1 | -1 | undefined> = { ArrowLeft: -1, ArrowRight: 1 };
const TAKES: Record<string, GanttDrag | undefined> = { ' ': 'move', s: 'start', e: 'end' };

root.addEventListener('keydown', event => {
  if (onKey(event)) event.preventDefault();
  keysHelp();
});

/** Do what a key says; whether it is one of ours. */
function onKey(event: KeyboardEvent): boolean {
  keyNote?.remove();
  const { ctrlKey, altKey, metaKey, shiftKey } = event;
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if ((ctrlKey || metaKey) && !altKey && (key === 'z' || key === 'y')) {
    if (!dragging) vscode.postMessage({ type: key === 'y' || shiftKey ? 'redo' : 'undo' });
    return true;
  }
  const isLetGo = key === ' ' || key === 'Enter';
  if (!isLetGo && !key.startsWith('Arrow') && !TAKES[key]) return false;
  if (dropped || dragging?.released) {
    heldKeys.push(event);
    return true;
  }
  if (dragging) {
    // With the mouse
    if (!dragging.keys) return false;
    const direction = STEPS[key];
    if (isLetGo) drop();
    else if (direction) {
      const size = shiftKey ? 'ten' : ctrlKey || altKey ? 'fine' : 'grid';
      dragging.keys.push({ direction, size });
      drag();
    }
    return true;
  }
  const hit = target(document.activeElement);
  if (!hit?.kind || ctrlKey || altKey || metaKey) return false;
  if (key === 'Enter') {
    const { range } = hit.bar ?? hit.at ?? hit.timeline;
    vscode.postMessage({ type: 'reveal', range, stay: false });
  } else if (TAKES[key]) pickUp({ ...hit, drag: TAKES[key] });
  else goTo(hit.element, key as Arrow);
  return true;
}

/** The keys that came while the source was on its way. */
function resumeKeys(): void {
  while (heldKeys.length > 0 && !dropped && !dragging?.released) {
    const [event] = heldKeys.splice(0, 1);
    onKey(event);
  }
  keysHelp();
}

function pickUp(hit: NonNullable<ReturnType<typeof dragAt>>): void {
  const { bar, drag, element } = hit;
  if (bar ? bar.drag.includes(drag) : drag === 'move') {
    takeHit(hit, 0, false, []);
    return;
  }
  const why = !bar
    ? 'It is one moment, without a start and an end. Space takes it.'
    : bar.kind === 'sequence'
      ? 'The first item starts where the sequence starts. E takes its end.'
      : bar.kind === 'stagger'
        ? 'The items have one start and one length. Space moves all of them.'
        : 'It cannot get an end: a later event is timed from the event before it.';
  keyNote = note(element, why);
  say(why);
}

/** The focus to the item an arrow key points at. */
function goTo(element: HTMLElement, arrow: Arrow): void {
  const items = Array.from(
    element.closest('.lanes')?.querySelectorAll<HTMLElement>('.bar, .route') ?? []
  );
  const places = items.map(item => {
    const { bar, at } = target(item) ?? {};
    return bar
      ? { row: Number.parseFloat(item.style.top) / LANE_HEIGHT, start: bar.start, end: bar.end }
      : { row: -1, start: at?.position ?? 0, end: at?.position ?? 0 };
  });
  const next = neighbour(places, items.indexOf(element), arrow);
  if (next !== undefined) items[next].focus();
}

/** Scroll the timeline along with the edge that the arrow keys move. */
function keepInSight({ track, lanes, grab, start, end, scale }: Drag, by: number): void {
  const time = (grab.drag === 'end' && end !== undefined ? end : start) + by;
  const x = (time / scale) * lanes.clientWidth;
  if (x > track.scrollLeft + track.clientWidth - 8) track.scrollLeft = x - track.clientWidth + 48;
  else if (x < track.scrollLeft) track.scrollLeft = Math.max(0, x - 48);
}

vscode.postMessage({ type: 'ready' });
