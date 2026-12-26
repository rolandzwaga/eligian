import $ from 'jquery';
import { describe, expect, test } from 'vitest';
import { EventLog } from '../agent/event-log.js';
import { preview } from '../agent/preview.js';
import { filterEvents } from '../panel/event-filter.js';
import { TIME_EVENT } from '../protocol.js';

const event = (name: string, topic: string | null = null) => ({
  engine: 1,
  time: 0,
  position: 0,
  name,
  topic,
  args: [],
});

describe('event log', () => {
  test('gives the events in order, in batches', () => {
    const log = new EventLog();
    for (let index = 0; index < 700; index++) log.add(event(index % 3 ? 'a' : TIME_EVENT));

    const first = log.after(0);
    const second = log.after(first.events[499].seq);

    expect(first.events).toHaveLength(500);
    expect(second.events).toHaveLength(200);
    expect([...first.events, ...second.events].map(({ seq }) => seq)).toEqual(
      Array.from({ length: 700 }, (_, index) => index + 1)
    );
  });

  test('time updates never push out other events', () => {
    const log = new EventLog();
    log.add(event('important'));
    for (let index = 0; index < 5000; index++) log.add(event(TIME_EVENT));

    const { events, missed } = log.after(0);

    expect(events[0].name).toBe('important');
    expect(events).toHaveLength(301);
    expect(missed).toBe(false);
  });

  test('says when events were dropped that the panel had not seen', () => {
    const log = new EventLog();
    for (let index = 0; index < 2010; index++) log.add(event('a'));

    expect(log.after(0).missed).toBe(true);
    expect(log.after(10).missed).toBe(false);
  });
});

describe('filter', () => {
  const events = [event('timeline-seek'), event('timeline-seek-request'), event(TIME_EVENT)].map(
    (item, seq) => ({ seq, ...item })
  );
  const names = (text: string, withTime = false) =>
    filterEvents([...events, { seq: 9, ...event('custom', 'Quiz') }], text, withTime).map(
      ({ name }) => name
    );

  test.each([
    ['', ['timeline-seek', 'timeline-seek-request', 'custom']],
    ['seek', ['timeline-seek', 'timeline-seek-request']],
    ['SEEK -request', ['timeline-seek']],
    ['quiz', ['custom']],
    ['-', ['timeline-seek', 'timeline-seek-request']],
  ])('"%s"', (text, expected) => {
    expect(names(text)).toEqual(expected);
  });

  test('time updates only when asked for', () => {
    expect(names('time', true)).toContain(TIME_EVENT);
    expect(names('time')).not.toContain(TIME_EVENT);
  });
});

describe('preview', () => {
  const element = document.createElement('p');
  element.id = 'x';
  element.className = 'a b';

  test.each([
    [undefined, 'undefined'],
    ['text', '"text"'],
    [1.5, '1.5'],
    [10n, '10n'],
    [Symbol('s'), 'Symbol(s)'],
    [function named() {}, 'ƒ named'],
    [new TypeError('bad'), 'TypeError: bad'],
    [element, '<p#x.a.b>'],
    [$(element), '$(<p#x.a.b>)'],
    [[1, [2, [3]]], '[1, [2, Array(1)]]'],
    [{ a: { b: { c: 1 } } }, '{a: {b: {…}}}'],
    [{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 }, '{a: 1, b: 2, c: 3, d: 4, e: 5, …}'],
  ])('%#: %s', (value, expected) => {
    expect(preview(value)).toBe(expected);
  });

  test('shortens long texts', () => {
    expect(preview('x'.repeat(500)).length).toBeLessThan(130);
  });

  test('runs no code of the page', () => {
    const value = {
      get secret() {
        throw new Error('read');
      },
    };

    expect(preview(value)).toBe('{secret: (getter)}');
  });

  test('survives a value that refuses to be read', () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();

    expect(preview(proxy)).toBe('(unreadable)');
  });
});
