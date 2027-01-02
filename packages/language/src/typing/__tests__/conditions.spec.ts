import { describe, expect, test } from 'vitest';
import {
  all,
  any,
  atMost,
  below,
  type Condition,
  canHold,
  dividedBy,
  equal,
  minus,
  not,
  oneOf,
  plus,
  sumOf,
  times,
  UNKNOWN,
} from '../conditions.js';
import { fractionOf } from '../fractions.js';

const s = sumOf;
const is = (name: string, value: number): Condition => equal(s(name), s(value));

describe('whether conditions can be true together', () => {
  /** A duration in an event: at least 0, and after what came before it within the event */
  const fitsInEvent = all(
    atMost(s(0), s('ms')),
    atMost(plus(s('started'), s('ms')), s('event.length'))
  );
  const facts = all(is('event.length', 1000), is('started', 0));

  test.each([
    [200, 'possible'],
    [1000, 'possible'],
    [5000, 'impossible'],
    [-5, 'impossible'],
  ] as const)('%d ms in an event of 1000 ms is %s', (ms, answer) => {
    expect(canHold(facts, is('ms', ms), fitsInEvent)).toBe(answer);
  });

  test('a length that is not known leaves room', () => {
    expect(canHold(is('started', 0), is('ms', 5000), fitsInEvent)).toBe('possible');
  });

  test('a relation between two values', () => {
    const timing = atMost(plus(s('delay'), s('duration')), s(1));
    expect(canHold(timing, is('delay', 0.9), is('duration', 0.1))).toBe('possible');
    expect(canHold(timing, is('delay', 0.9), is('duration', 0.2))).toBe('impossible');
    expect(canHold(timing, below(s(0.5), s('delay')), below(s(0.5), s('duration')))).toBe(
      'impossible'
    );
  });

  test('numbers are exact', () => {
    expect(canHold(equal(plus(s(0.1), s(0.2)), s(0.3)))).toBe('possible');
    expect(canHold(equal(times(dividedBy(s('x'), s(3)), s(3)), s('x')))).toBe('possible');
    expect(canHold(not(equal(times(dividedBy(s('x'), s(3)), s(3)), s('x'))))).toBe('impossible');
    expect(fractionOf(1.5e-7)).toEqual({ over: 3n, under: 20_000_000n });
    expect(fractionOf(-1e21)).toEqual({ over: -(10n ** 21n), under: 1n });
  });

  test('a condition and its opposite', () => {
    const condition = any(all(below(s('a'), s('b')), is('c', 2)), oneOf('how', ['x', true]));
    expect(canHold(condition)).toBe('possible');
    expect(canHold(not(condition))).toBe('possible');
    expect(canHold(condition, not(condition))).toBe('impossible');
  });

  test('differences', () => {
    const between = all(atMost(s(1), s('x')), atMost(s('x'), s(2)));
    expect(canHold(between, not(is('x', 1)), not(is('x', 2)))).toBe('possible');
    const one = all(atMost(s(1), s('x')), atMost(s('x'), s(1)));
    expect(canHold(one, not(is('x', 1)))).toBe('impossible');
  });

  test('fixed lists of values', () => {
    const how = oneOf('how', ['append', 'prepend']);
    expect(canHold(how, oneOf('how', ['append']))).toBe('possible');
    expect(canHold(how, oneOf('how', ['overwrite']))).toBe('impossible');
    expect(canHold(how, not(oneOf('how', ['append'])), not(oneOf('how', ['prepend'])))).toBe(
      'impossible'
    );
  });

  test('nothing, and a choice of nothing', () => {
    expect(canHold()).toBe('possible');
    expect(canHold(any())).toBe('impossible');
  });
});

describe('what it cannot decide', () => {
  test('the product of two names, a division by a name or by 0, and a number that is none', () => {
    for (const sum of [
      times(s('a'), s('b')),
      dividedBy(s(1), s('a')),
      dividedBy(s('a'), s(0)),
      s(Number.NaN),
      s(Number.POSITIVE_INFINITY),
    ]) {
      expect(canHold(atMost(sum, s(1)))).toBe('unknown');
    }
    expect(canHold(atMost(minus(times(s('a'), s(0)), s(1)), s(0)))).toBe('possible');
  });

  test('something unknown does not hide what is impossible without it', () => {
    expect(canHold(UNKNOWN, is('a', 1), is('a', 2))).toBe('impossible');
    expect(canHold(any(UNKNOWN, is('a', 1)), is('a', 1))).toBe('possible');
    expect(canHold(not(UNKNOWN))).toBe('unknown');
  });

  test('a name that is a text and a number, because JavaScript converts', () => {
    expect(canHold(oneOf('a', ['5']), is('a', 5))).toBe('unknown');
  });

  test('too many ways: it gives up, and soon', () => {
    const choices = Array.from({ length: 30 }, (_, i) =>
      any(is(`x${i}`, 1), is(`x${i}`, 2), is(`x${i}`, 3))
    );
    const total = Array.from({ length: 30 }, (_, i) => s(`x${i}`)).reduce(plus, s(0));
    expect(canHold(...choices, equal(total, s(29)))).toBe('unknown');
  });
});

/** The same row of numbers every time */
function random(seed: number): (below: number) => number {
  let state = seed;
  return limit => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >> 8) % limit;
  };
}

type Values = Readonly<Record<string, number>>;
type Tried = readonly [Condition, (values: Values) => boolean];

const NAMES = ['a', 'b', 'c'] as const;
const GRID = [-2, -1, 0, 1, 2];

/** A random condition, next to the same thing as an ordinary function */
function anyCondition(next: (below: number) => number, depth: number): Tried {
  const kind = depth === 0 ? 0 : next(4);
  if (kind === 1) {
    const [condition, holds] = anyCondition(next, depth - 1);
    return [not(condition), values => !holds(values)];
  }
  if (kind > 1) {
    const parts = Array.from({ length: 1 + next(3) }, () => anyCondition(next, depth - 1));
    const conditions = parts.map(([condition]) => condition);
    return kind === 2
      ? [all(...conditions), values => parts.every(([, holds]) => holds(values))]
      : [any(...conditions), values => parts.some(([, holds]) => holds(values))];
  }
  const factors = NAMES.map(() => next(5) - 2);
  const right = next(7) - 3;
  const left = NAMES.map((name, i) => times(s(name), s(factors[i]))).reduce(plus, s(0));
  const sum = (values: Values) =>
    NAMES.reduce((total, name, i) => total + factors[i] * values[name], 0);
  switch (next(3)) {
    case 0:
      return [below(left, s(right)), values => sum(values) < right];
    case 1:
      return [atMost(left, s(right)), values => sum(values) <= right];
    default:
      return [equal(left, s(right)), values => sum(values) === right];
  }
}

test('random conditions: never impossible when there are values for it', () => {
  const next = random(71);
  const points = GRID.flatMap(a => GRID.flatMap(b => GRID.map(c => ({ a, b, c }))));
  const answers = { possible: 0, impossible: 0, unknown: 0 };
  for (let i = 0; i < 1500; i++) {
    const [condition, holds] = anyCondition(next, 3);
    const answer = canHold(condition);
    answers[answer]++;
    if (answer === 'impossible') expect(points.some(holds)).toBe(false);
    // Values that are filled in leave nothing open
    const point = points[next(points.length)];
    const filledIn = NAMES.map(name => is(name, point[name]));
    expect(canHold(condition, ...filledIn)).toBe(holds(point) ? 'possible' : 'impossible');
  }
  expect(answers.unknown).toBe(0);
  expect(answers.impossible).toBeGreaterThan(20);
});
