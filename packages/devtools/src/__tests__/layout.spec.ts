import { describe, expect, test } from 'vitest';
import { axisEnd, covers, formatPosition, formatShort, packLanes, ticks } from '../panel/layout.js';
import type { ActionDescription, TimelineDescription } from '../protocol.js';

const action = (id: string, start: number, end: number | null): ActionDescription => ({
  id,
  name: id,
  summary: '',
  start,
  end,
  startOperations: [],
  endOperations: [],
});

const timeline = (over: Partial<TimelineDescription>): TimelineDescription => ({
  uri: 't',
  type: 'animation',
  duration: null,
  loop: false,
  actions: [],
  routes: [],
  ...over,
});

describe('layout', () => {
  test('overlapping actions get lanes below each other; a free lane is used again', () => {
    const bars = packLanes([
      action('late', 5, 6),
      action('a', 0, 5),
      action('open', 1, null),
      action('b', 2, 3),
      action('c', 3, 4),
    ]);

    expect(bars.map(({ action, lane }) => [action.id, lane])).toEqual([
      ['a', 0],
      ['open', 1],
      ['b', 2],
      ['c', 2],
      ['late', 0],
    ]);
  });

  test('the axis ends at the duration, or at what comes after it', () => {
    expect(axisEnd(timeline({ duration: 10 }), null)).toBe(10);
    expect(axisEnd(timeline({ duration: 10 }), 12)).toBe(12);
    expect(axisEnd(timeline({ actions: [action('a', 3, null)] }), null)).toBe(3);
    expect(axisEnd(timeline({ duration: 5, routes: [{ name: 'r', position: 7 }] }), null)).toBe(7);
    expect(axisEnd(timeline({}), null)).toBe(0);
  });

  test('an action covers its start, not its end', () => {
    expect([0.9, 1, 2.9, 3].map(position => covers(action('a', 1, 3), position))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(covers(action('a', 1, null), 999)).toBe(true);
  });

  test('the axis has at most eleven labels', () => {
    expect(ticks(10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ticks(0.3)).toEqual([0, 0.1, 0.2, 0.3]);
    expect(ticks(0)).toEqual([]);
    for (const end of [0.05, 7, 61, 1234, 99_999]) expect(ticks(end).length).toBeLessThan(12);
  });

  test('positions are readable', () => {
    expect(formatPosition(7.256)).toBe('7.26s');
    expect(formatPosition(67.25)).toBe('1:07.25');
    expect(formatShort(7)).toBe('7s');
    expect(formatShort(7.5)).toBe('7.5s');
    expect(formatShort(120)).toBe('2:00');
    // Rounded up to a full minute
    expect(formatPosition(119.999)).toBe('2:00.00');
    expect(formatPosition(59.999)).toBe('1:00.00');
    expect(formatShort(59.999)).toBe('1:00');
    expect(formatShort(90.000000001)).toBe('1:30');
  });
});
