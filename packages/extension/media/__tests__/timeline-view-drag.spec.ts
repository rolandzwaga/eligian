/**
 * The arithmetic of dragging in the timeline view.
 */
import type { GanttBar, GanttTimeline, TimelineEffects } from '@eligian/language';
import { describe, expect, test } from 'vitest';
import {
  dragBy,
  dragged,
  grabbed,
  gridStep,
  type Lanes,
  nameOffsets,
  neighbour,
  packedLanes,
  rowsOf,
  settle,
  stepBy,
} from '../timeline-view-drag.js';

const ALL = ['move', 'start', 'end'] as const;

describe('what the pointer grabs', () => {
  test('the edges, else the whole', () => {
    expect(grabbed(2, 100, ALL)).toBe('start');
    expect(grabbed(50, 100, ALL)).toBe('move');
    expect(grabbed(97, 100, ALL)).toBe('end');
  });

  test('a narrow bar keeps a middle to move it by', () => {
    expect(grabbed(4, 8, ALL)).toBe('move');
    expect(grabbed(1, 8, ALL)).toBe('start');
  });

  test('only what the bar allows', () => {
    expect(grabbed(97, 100, ['move'])).toBe('move');
    expect(grabbed(50, 100, ['end'])).toBeUndefined();
    expect(grabbed(2, 100, ['end'])).toBeUndefined();
  });
});

test('the grid follows the scale', () => {
  expect(gridStep(10 / 800)).toBe(0.05);
  expect(gridStep(120 / 800)).toBe(0.5);
  expect(gridStep(3600)).toBe(60);
});

const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } };
const bar = (id: number, start: number, end: number, more: Partial<GanttBar> = {}): GanttBar => ({
  id,
  label: `b${id}`,
  detail: '',
  kind: 'at',
  start,
  end,
  lane: 0,
  range,
  drag: ALL,
  ...more,
});
const timeline = (...bars: GanttBar[]): GanttTimeline => ({
  name: 'T',
  uri: 'T',
  provider: 'raf',
  duration: Math.max(0, ...bars.filter(b => !b.open).map(b => b.end)),
  lanes: 1,
  bars,
  lifecycle: [],
  unresolved: 0,
  routes: [],
  marks: [],
  range,
});
const effects = (...bars: [number, number][]): TimelineEffects => ({
  bars: bars.map(([start, end]) => ({ start, end })),
  routes: [],
  marks: [],
});

describe('how far a drag goes (0.1 s per pixel, a grid of 0.5 s)', () => {
  const go = (
    drag: 'move' | 'start' | 'end',
    pixels: number,
    others: { bar: GanttBar; moves: [number, number] }[] = [],
    free = false,
    own = bar(0, 2, 5)
  ) =>
    dragBy(
      { start: own.start, end: own.end, drag },
      pixels,
      {
        timeline: timeline(own, ...others.map(other => other.bar)),
        effects: effects(
          [drag === 'end' ? 0 : 1, drag === 'start' ? 0 : 1],
          ...others.map(other => other.moves)
        ),
        secondsPerPixel: 0.1,
      },
      free
    );

  test('by whole steps, onto the grid', () => {
    expect(go('move', 12)).toEqual({ by: 1 });
    expect(go('end', -12)).toEqual({ by: -1 });
    expect(go('move', 6, [], false, bar(0, 2.13, 5.13))).toEqual({ by: 0.37 });
  });

  test('either edge snaps to a time that is near and stays', () => {
    const still = { bar: bar(1, 6.33, 9), moves: [0, 0] as [number, number] };
    expect(go('move', 12, [still])).toEqual({ by: 1.33, snapped: 6.33 });
    expect(go('start', 12, [still])).toEqual({ by: 1 });
    // Not to what moves along: that is always as near as it was
    expect(go('move', 12, [{ ...still, moves: [1, 1] }])).toEqual({ by: 1 });
    // Alt: no snapping, hundredths of a second
    expect(go('move', 12.3, [still], true)).toEqual({ by: 1.23 });
  });

  test('back where it was: the time it had, also off the grid', () => {
    expect(go('move', 2, [], false, bar(0, 2.13, 5.13))).toEqual({ by: 0 });
    expect(go('end', -2, [{ bar: bar(1, 4.9, 9), moves: [0, 0] }])).toEqual({ by: 0 });
  });

  test('an open range gets an end before that of the timeline', () => {
    const open = bar(0, 2, 9, { open: true });
    const last = { bar: bar(1, 0, 9), moves: [0, 0] as [number, number] };
    expect(go('end', -30, [last], false, open)).toEqual({ by: -3 });
    expect(go('end', 30, [last], false, open)).toEqual({ by: 0 });
    expect(go('end', -300, [last], false, open)).toEqual({ by: -6.5 });
    const now = dragged(timeline(open, last.bar), effects([0, 1], [0, 0]), -3);
    expect(now.bars[0]).toMatchObject({ start: 2, end: 6 });
    expect(now.bars[0].open).toBeUndefined();
  });

  test('not before 0, and never without a length', () => {
    expect(go('move', -500)).toEqual({ by: -2 });
    expect(go('start', 500)).toEqual({ by: 2.5 });
    expect(go('end', -500)).toEqual({ by: -2.5 });
  });

  test('a bar shorter than a step can only grow', () => {
    expect(go('end', -50, [], false, bar(0, 1, 1.2))).toEqual({ by: 0 });
    expect(go('end', 8, [], false, bar(0, 1, 1.2))).toEqual({ by: 0.8 });
  });

  test('the limits hold for what moves along too', () => {
    // `at intro.end - 2s..`: 1 s from the beginning; `at intro.end..6s`: no longer than 1 s
    expect(go('end', -20, [{ bar: bar(1, 1, 9), moves: [1, 0] }])).toEqual({ by: -1 });
    expect(go('end', 50, [{ bar: bar(1, 5, 6), moves: [1, 0] }])).toEqual({ by: 0.5 });
  });
});

describe('a mark stays in the timeline', () => {
  const at = (position: number) => ({ name: 'm', position, range });
  /** Drag the first mark by 10 s, one way or the other */
  const far = (
    pixels: number,
    of: Partial<GanttTimeline>,
    moves: Partial<TimelineEffects> = {},
    bars = [bar(0, 0, 4), bar(1, 4, 8)]
  ) => {
    const marks = of.marks ?? [at(7)];
    return dragBy({ start: marks[0].position, drag: 'move', isPosition: true }, pixels, {
      timeline: { ...timeline(...bars), lastPosition: 8, ...of, marks },
      effects: {
        ...effects([0, 0], [0, 0]),
        marks: marks.map((_, i) => (i === 0 ? 1 : 0)),
        ...moves,
      },
      secondsPerPixel: 0.1,
    }).by;
  };

  test('until the last event ends, or the duration of its own, or the file', () => {
    expect(far(100, {})).toBe(1);
    expect(far(100, { lastPosition: 12 }, { duration: 0 })).toBe(5);
    // A duration that is attached to the mark goes along
    expect(far(100, { lastPosition: 12 }, { duration: 1 })).toBe(10);
    expect(far(100, { lastPosition: 9.2, provider: 'video' })).toBe(2.2);
    // A file of which the length is not known, an event timed at runtime
    expect(far(100, { lastPosition: undefined })).toBe(10);
    // Not between whole milliseconds past the end
    expect(far(100, { lastPosition: 9.0006 }, { duration: 0 })).toBe(2);
  });

  test('the last event may be attached to the mark, or a mark to the mark', () => {
    expect(far(100, {}, { bars: effects([0, 0], [1, 1]).bars })).toBe(10);
    expect(far(100, { marks: [at(2), at(6)] }, { marks: [1, 1] })).toBe(2);
  });

  test('one that is outside already can only come back', () => {
    expect(far(50, { marks: [at(9)] })).toBe(0);
    expect(far(-20, { marks: [at(9)] })).toBe(-2);
    // Also in a timeline without events
    expect(far(50, { marks: [at(9)], lastPosition: 0 }, { bars: [] }, [])).toBe(0);
    expect(far(-20, { marks: [at(9)], lastPosition: 0 }, { bars: [] }, [])).toBe(-2);
  });
});

describe('the arrow keys', () => {
  const own = bar(0, 2.13, 5.13);
  const context = {
    timeline: timeline(own, bar(1, 5.4, 9)),
    effects: effects([1, 1], [0, 0]),
    secondsPerPixel: 0.1,
  };
  const step = (by: number, direction: 1 | -1, size: 'grid' | 'ten' | 'fine' = 'grid') =>
    stepBy({ start: 2.13, end: 5.13, drag: 'move' }, by, direction, size, context);

  test('to the next line of the grid, ten further, or a hundredth', () => {
    expect([step(0, 1), step(0.37, 1), step(0, -1)]).toEqual([0.37, 0.87, -0.13]);
    expect([step(0, 1, 'ten'), step(0, 1, 'fine'), step(0.37, -1, 'fine')]).toEqual([
      4.87, 0.01, 0.36,
    ]);
    // As far as the mouse
    expect(step(0, -1, 'ten')).toBe(-2.13);
    expect(step(-2.13, -1)).toBe(-2.13);
  });

  test('go to the next bar in the row, or the nearest in the next one', () => {
    const at = (row: number, start: number, end = start) => ({ row, start, end });
    const places = [
      at(0, 0, 4),
      at(0, 4, 8),
      at(1, 0, 9),
      at(3, 5, 6),
      at(3, 7, 9),
      at(-1, 5),
      at(-1, 0),
    ];
    const go = (from: number, arrow: 'Left' | 'Right' | 'Up' | 'Down') =>
      neighbour(places, from, `Arrow${arrow}`);
    expect([go(0, 'Right'), go(1, 'Left'), go(0, 'Left')]).toEqual([1, 0, undefined]);
    expect([go(1, 'Down'), go(2, 'Up'), go(2, 'Down'), go(4, 'Down')]).toEqual([
      2,
      0,
      3,
      undefined,
    ]);
    // The names of routes and marks are above the first row
    expect([go(1, 'Up'), go(5, 'Left'), go(5, 'Down'), go(5, 'Up')]).toEqual([5, 6, 1, undefined]);
  });
});

test('names of marks: right of the line, left of it at the side, never over each other', () => {
  const name = (position: number, width = 40) => ({ at: position, width });
  expect(nameOffsets([name(10), name(100)], 0, 500)).toEqual([0, 0]);
  expect(nameOffsets([name(490)], 0, 500)).toEqual([-40]);
  // The same moment: next to each other, also at the left side
  expect(nameOffsets([name(100), name(100)], 0, 500)).toEqual([0, -40]);
  expect(nameOffsets([name(0), name(0), name(5)], 0, 500)).toEqual([0, 40, 75]);
  expect(nameOffsets([name(490), name(495)], 0, 500)).toEqual([-40, -85]);
  // The dragged one goes first; one that is scrolled out of sight is left alone
  expect(nameOffsets([name(100), name(110)], 0, 500, 1)).toEqual([-40, 0]);
  expect(nameOffsets([name(600), name(-50)], 0, 500)).toEqual([0, 0]);
});

describe('the timeline during a drag', () => {
  test('everything at its own rate; an open range ends with the timeline', () => {
    const before = timeline(bar(0, 0, 4), bar(1, 4, 6), bar(2, 1, 6, { open: true }));
    const now = dragged(before, effects([0, 1], [1, 1], [0, 0]), 1.5);
    expect(now.bars.map(b => [b.start, b.end])).toEqual([
      [0, 5.5],
      [5.5, 7.5],
      [1, 7.5],
    ]);
    expect(now.duration).toBe(7.5);
    // A duration of its own, attached to what moves or not
    const own = (duration: number) =>
      dragged(before, { ...effects([0, 1], [1, 1], [0, 0]), duration }, 1.5).bars[2].end;
    expect([own(0), own(1)]).toEqual([6, 7.5]);
    // The last time of a mark goes along, except in a video
    const last = (provider: string) =>
      dragged({ ...before, provider, lastPosition: 6 }, effects([0, 1], [1, 1], [0, 0]), 1.5)
        .lastPosition;
    expect([last('raf'), last('video')]).toEqual([7.5, 6]);
  });
});

describe('rows', () => {
  /** Chapters behind each other, and two rows of open ranges below them */
  const chapters = timeline(
    bar(0, 0, 4),
    bar(1, 4, 8),
    bar(2, 8, 12),
    bar(3, 0, 12, { open: true, lane: 1 }),
    bar(4, 4, 12, { open: true, lane: 2 })
  );
  const still: [number, number] = [0, 0];
  const after = (moves: [number, number][], by: number, from: Lanes, first?: number) =>
    settle(dragged(chapters, effects(...moves), by), chapters, from, first);
  const first = packedLanes(chapters);

  test('a bar stays in its lane, which opens up below it for what it overlaps', () => {
    expect(rowsOf(first)).toEqual([0, 0, 0, 1, 2]);
    const longer: [number, number][] = [[0, 1], still, still, still, still];
    // Over the second chapter, and over the third as well: they are not on top of each other
    expect(rowsOf(after(longer, 1, first, 0))).toEqual([0, 1, 0, 2, 3]);
    expect(rowsOf(after(longer, 5, first, 0))).toEqual([0, 1, 1, 2, 3]);
    // Back again: everything is where it was
    expect(rowsOf(after(longer, 0, first, 0))).toEqual([0, 0, 0, 1, 2]);
  });

  test('also in a drag of its own, after a drop', () => {
    const over = dragged(chapters, effects(still, [1, 1], still, still, still), -2);
    const dropped = settle(over, chapters, first, 1);
    expect(rowsOf(dropped)).toEqual([1, 0, 0, 2, 3]);
    // The edited source has the same times: nothing moves, whichever bar is next
    expect(settle(over, over, dropped)).toEqual(dropped);
    expect(settle(over, over, dropped, 0)).toEqual(dropped);
    expect(rowsOf(settle(chapters, over, dropped, 1))).toEqual([0, 0, 0, 1, 2]);
    // The bar that gave way keeps its row while it is dragged over the other, and is back past it
    const past = dragged(over, effects([1, 1], still, still, still, still), 1);
    expect(rowsOf(settle(past, over, dropped, 0))).toEqual([1, 0, 0, 2, 3]);
  });

  test('three on top of each other', () => {
    const all = timeline(bar(0, 0, 4), bar(1, 0, 4), bar(2, 0, 4));
    const { sub } = settle(all, chapters, { lane: [0, 0, 0], sub: [0, 0, 0] }, 2);
    expect(sub).toEqual([1, 2, 0]);
    expect(settle(all, all, { lane: [0, 0, 0], sub }, 1).sub).toEqual(sub);
  });
});
