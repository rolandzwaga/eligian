/**
 * The arithmetic of dragging in the timeline view.
 */
import type { GanttBar, GanttTimeline, TimelineEffects } from '@eligian/language';
import { describe, expect, test } from 'vitest';
import { dragBy, dragged, grabbed, gridStep, keepRows } from '../timeline-view-drag.js';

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
  });

  test('what is dragged onto a bar gives way, not the bar that was there', () => {
    const before = timeline(bar(0, 0, 2), bar(1, 2, 4), bar(2, 4, 6));
    const over = dragged(before, effects([0, 0], [1, 1], [0, 0]), 0.5);
    expect(keepRows(over, before, [0, 0, 0], 1)).toEqual([0, 1, 0]);
    // Past it there is room again
    const past = dragged(before, effects([0, 0], [1, 1], [0, 0]), 4);
    expect(keepRows(past, before, [0, 0, 0], 1)).toEqual([0, 0, 0]);
    // The edited source comes back with the same times: the same rows
    expect(keepRows(over, before, [0, 1, 0])).toEqual([0, 1, 0]);
  });

  test('the nearest free row, below first', () => {
    const before = timeline(bar(0, 0, 2), bar(1, 3, 5), bar(2, 3, 5), bar(3, 6, 8));
    const now = dragged(before, effects([1, 1], [0, 0], [0, 0], [0, 0]), 3);
    expect(keepRows(now, before, [1, 1, 2, 0], 0)[0]).toBe(0);
    expect(keepRows(now, before, [0, 0, 1, 0], 0)[0]).toBe(2);
  });
});
