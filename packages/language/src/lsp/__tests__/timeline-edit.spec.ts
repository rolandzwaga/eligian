/**
 * Drag to edit in the timeline view: what a drag changes in the source. Every
 * case is checked twice: the text, and that the edited program puts the bar
 * where it was dropped.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import type { Program } from '../../generated/ast.js';
import { type TimelineGrab, timelineEdit, timelineEffects } from '../timeline-edit.js';
import { type GanttDrag, type GanttTimeline, timelineGantt } from '../timeline-gantt.js';

let ctx: TestContext;
beforeAll(() => {
  ctx = createTestContext();
});

const OPS = '[ selectElement("#a") ] []';

/** The body of a timeline after `const beat = 2s`; the last line is what is dragged. */
const program = (body: string) =>
  `const beat = 2s\ntimeline "T" in "#stage" using raf {\n${body}\n}`;

const parse = async (source: string) => {
  const document = await ctx.parse(source);
  expect(document.parseResult.parserErrors).toEqual([]);
  return document.parseResult.value as Program;
};

/** Every time in the timeline: of its bars by id, its routes and its marks. */
const times = ({ bars, routes, marks }: GanttTimeline) => ({
  bars: [...bars]
    .sort((a, b) => a.id - b.id)
    .map(bar => ({ start: bar.start, end: bar.open ? undefined : bar.end })),
  positions: [...routes, ...marks].map(at => at.position),
});

/** The last thing of the timeline in the source: what the tests drag. */
function lastThing({ bars, routes, marks }: GanttTimeline): Omit<TimelineGrab, 'drag'> {
  const things = [
    ...bars.map(bar => ({ kind: 'bar' as const, id: bar.id, range: bar.range })),
    ...routes.map((route, id) => ({ kind: 'route' as const, id, range: route.range })),
    ...marks.map((mark, id) => ({ kind: 'mark' as const, id, range: mark.range })),
  ].sort((a, b) => a.range.start.line - b.range.start.line || a.id - b.id);
  const { kind, id } = things[things.length - 1];
  return { timeline: 0, kind, id };
}

/**
 * Drag the last thing of `body` and give the edited body. Everything in the
 * timeline has to be where {@link timelineEffects} said it would be.
 */
async function drag(body: string, how: GanttDrag, by: number): Promise<string> {
  const source = program(body);
  const before = await parse(source);
  const [timeline] = timelineGantt(before);
  const grab = { ...lastThing(timeline), drag: how };
  const edits = timelineEdit(before, grab, by);
  const effects = timelineEffects(before, grab);
  if (!edits || !effects) throw new Error('not draggable');
  const moved = grab.kind === 'bar' ? effects.bars[grab.id] : effects[`${grab.kind}s`][grab.id];
  expect(moved).toEqual(
    grab.kind === 'bar'
      ? {
          start: how === 'end' ? 0 : 1,
          end: how === 'start' || timeline.bars.find(bar => bar.id === grab.id)?.open ? 0 : 1,
        }
      : 1
  );
  const edited = TextDocument.applyEdits(TextDocument.create('x', 'eligian', 1, source), edits);
  const now = times(timelineGantt(await parse(edited))[0]);
  const was = times(timeline);
  now.bars.forEach(({ start, end }, i) => {
    expect(start).toBeCloseTo(was.bars[i].start + effects.bars[i].start * by, 5);
    if (end !== undefined)
      expect(end).toBeCloseTo((was.bars[i].end ?? 0) + effects.bars[i].end * by, 5);
  });
  now.positions.forEach((position, i) => {
    const per = [...effects.routes, ...effects.marks][i];
    expect(position).toBeCloseTo(was.positions[i] + per * by, 5);
  });
  return edited.split('\n').slice(2, -1).join('\n');
}

describe('a time range', () => {
  test.each<[string, GanttDrag, number, string]>([
    // Plain numbers keep their unit
    ['2s..5s', 'move', 0.5, '2.5s..5.5s'],
    ['2s..5s', 'start', -0.5, '1.5s..5s'],
    ['2s..5s', 'end', 1, '2s..6s'],
    ['500ms..1500ms', 'move', 0.25, '750ms..1750ms'],
    ['2..5', 'move', 0.5, '2.5..5.5'],
    ['1m..2m', 'end', 30, '1m..2.5m'],
    // … unless that gives a long fraction
    ['1m..2m', 'end', 1, '1m..121s'],
    // A length stays a length
    ['2s for 3s', 'move', 1, '3s for 3s'],
    ['2s for 3s', 'end', 1, '2s for 4s'],
    ['2s for 3s', 'start', 1, '3s for 2s'],
    // A constant keeps its value for everything else that uses it
    ['@beat for @beat', 'move', 0.5, '@beat + 0.5s for @beat'],
    ['@beat for @beat', 'end', -0.5, '@beat for @beat - 0.5s'],
    ['@beat * 2..@beat * 3', 'move', 1, '@beat * 2 + 1s..@beat * 3 + 1s'],
    ['@beat * 2 + 500ms..9s', 'start', 0.25, '@beat * 2 + 750ms..9s'],
    // Without an end: only the start
    ['2s..', 'move', 1, '3s..'],
  ])('at %s, %s by %d', async (range, how, by, expected) => {
    expect(await drag(`at ${range} ${OPS}`, how, by)).toBe(`at ${expected} ${OPS}`);
  });

  test.each<[string, GanttDrag, number, string]>([
    // The event stays attached to the label
    ['intro.end..intro.end + 3s', 'move', 0.5, 'intro.end + 0.5s..intro.end + 3.5s'],
    ['intro.end + 0.5s..intro.end + 3s', 'move', -0.5, 'intro.end..intro.end + 2.5s'],
    ['intro.end + 1s..9s', 'start', -1.5, 'intro.end - 0.5s..9s'],
    ['intro.end - 1s..9s', 'start', 1.5, 'intro.end + 0.5s..9s'],
    ['intro.end - 1s..9s', 'start', 1, 'intro.end..9s'],
    ['intro.start + 1s for 2s', 'end', 1, 'intro.start + 1s for 3s'],
    ['(intro.end + 1s) * 1..9s', 'start', 1, '(intro.end + 1s) * 1 + 1s..9s'],
    ['(intro.end + 1s)..9s', 'start', 1, '(intro.end + 2s)..9s'],
    ['(intro.end)..9s', 'start', 1, '(intro.end) + 1s..9s'],
    ['intro.end + 1s + @beat..9s', 'start', 1, 'intro.end + 2s + @beat..9s'],
    // A number that would become negative stays, with an offset after it
    ['1s + @beat..9s', 'start', -2, '1s + @beat - 2s..9s'],
    // From the end of the previous event
    ['+1s..+3s', 'move', 0.5, '+1.5s..+3.5s'],
    ['+0s for 2s', 'move', -0.5, '+0s - 0.5s for 2s'],
    ['+0s - 0.5s for 2s', 'move', 0.5, '+0s for 2s'],
    ['intro.end..', 'move', 0.5, 'intro.end + 0.5s..'],
  ])('after a label: at %s, %s by %d', async (range, how, by, expected) => {
    const intro = `at 0s..4s as intro ${OPS}\n`;
    expect(await drag(`${intro}at ${range} ${OPS}`, how, by)).toBe(`${intro}at ${expected} ${OPS}`);
  });

  test('the end of an open range: it gets a length, and stays attached', async () => {
    const intro = `at 0s..9s as intro ${OPS}\n`;
    const closed = async (range: string, by: number, action = OPS) => {
      const value = await parse(program(`${intro}at ${range} ${action}`));
      const grab = { timeline: 0, kind: 'bar', id: 1, drag: 'end' } as const;
      expect(timelineEffects(value, grab)).toMatchObject({
        bars: [
          { start: 0, end: 0 },
          { start: 0, end: 1 },
        ],
      });
      const text = TextDocument.create('x', 'eligian', 1, program(`${intro}at ${range} ${action}`));
      const edited = TextDocument.applyEdits(text, timelineEdit(value, grab, by) ?? []);
      const [timeline] = timelineGantt(await parse(edited));
      expect(timeline.bars.find(bar => bar.id === 1)).toMatchObject({ end: 9 + by });
      expect(timeline.bars.some(bar => bar.open)).toBe(false);
      return edited.split('\n')[3];
    };
    expect(await closed('2s..', -3)).toBe(`at 2s for 4s ${OPS}`);
    expect(await closed('intro.start + 1s ..', -3.5)).toBe(`at intro.start + 1s for 4.5s ${OPS}`);
    expect(await closed('@beat..', -3, 'selectElement("#a")')).toBe(
      'at @beat for 4s selectElement("#a")'
    );
  });

  test('an offset over two lines leaves no gap behind', async () => {
    const intro = `at 0s..4s as intro ${OPS}\n`;
    expect(await drag(`${intro}at intro.end\n + 1s..9s ${OPS}`, 'start', -1)).toBe(
      `${intro}at intro.end..9s ${OPS}`
    );
  });
});

describe('sequences, staggers, marks and routes', () => {
  test('a longer sequence item; the start of an item is the boundary with the one before', async () => {
    const items = (a: string, b: string) =>
      `sequence {\nselectElement("#a") for ${a}\nfor ${b} as x ${OPS}\n}`;
    expect(await drag(items('2s', '3s'), 'end', 1)).toBe(items('2s', '4s'));
    expect(await drag(items('2s', '3s'), 'start', 0.5)).toBe(items('2.5s', '2.5s'));
    expect(await drag(items('2s', '3s'), 'move', 0.5)).toBe(items('2.5s', '3s'));
    expect(await drag(items('@beat', '3s'), 'start', -0.5)).toBe(items('@beat - 0.5s', '3.5s'));
  });

  test('the items of a stagger move together, from any item', async () => {
    const stagger = (at: string, length: string) =>
      `at 0s..4s as intro ${OPS}\nstagger 200ms ["#a", "#b"]${at} with selectElement(@@item) for ${length}`;
    expect(await drag(stagger(' at 1s', '1s'), 'move', 1)).toBe(stagger(' at 2s', '1s'));
    expect(await drag(stagger(' at intro.end', '1s'), 'end', 1)).toBe(
      stagger(' at intro.end', '2s')
    );
    // Without `at` it starts where the previous event ends
    expect(await drag(stagger('', '1s'), 'move', 0.5)).toBe(stagger(' at +0.5s', '1s'));
    expect(await drag(stagger('', '1s'), 'move', -0.5)).toBe(stagger(' at +0s - 0.5s', '1s'));
  });

  test('a mark and a route', async () => {
    const intro = `at 0s..4s as intro ${OPS}\n`;
    expect(await drag(`${intro}mark vscode at 3s`, 'move', 1)).toBe(`${intro}mark vscode at 4s`);
    expect(await drag(`${intro}route "b" at intro.end label "B"`, 'move', -1)).toBe(
      `${intro}route "b" at intro.end - 1s label "B"`
    );
  });
});

describe('what cannot be dragged', () => {
  const at = async (body: string) => {
    const value = await parse(program(body));
    return { value, bars: timelineGantt(value)[0].bars };
  };

  test('the view knows what each bar allows', async () => {
    const { bars } = await at(
      `at 0s..1s ${OPS}\nsequence {\nfor 1s ${OPS}\nfor 1s ${OPS}\n}\nat 5s.. ${OPS}\nstagger 1s ["#a"] at 6s with selectElement(@@item) for 1s`
    );
    expect(bars.map(bar => bar.drag)).toEqual([
      ['move', 'start', 'end'],
      ['end'],
      ['move', 'start', 'end'],
      ['move', 'start', 'end'],
      ['move', 'end'],
    ]);
  });

  test('an open range gets an end, unless something counts from the event before it', async () => {
    const drags = async (after: string) =>
      (await at(`at 0s..9s ${OPS}\nat 1s.. ${OPS}\n${after}`)).bars.find(bar => bar.open)?.drag;
    const [closable, open] = [
      ['move', 'start', 'end'],
      ['move', 'start'],
    ];
    expect(await drags('')).toEqual(closable);
    expect(await drags(`at 3s..4s ${OPS}\nat +1s for 1s ${OPS}`)).toEqual(closable);
    expect(await drags(`at +1s for 1s ${OPS}`)).toEqual(open);
    expect(await drags(`at 2s.. ${OPS}\nmark m at +1s\nat 3s..4s ${OPS}`)).toEqual(open);
    expect(await drags(`sequence {\nfor 1s ${OPS}\n}`)).toEqual(open);
    expect(await drags('stagger 1s ["#a"] with selectElement(@@item) for 1s')).toEqual(open);
    expect(await drags('route "r" at +1s')).toEqual(open);
  });

  test('no edits for something that is not there, or does not allow the drag', async () => {
    const { value } = await at(`at 1s..2s ${OPS}\nat 3s.. ${OPS}\nmark m at 1s`);
    const grab = { timeline: 0, kind: 'bar' as const, id: 0, drag: 'move' as const };
    expect(timelineEdit(value, grab, 1)).toHaveLength(2);
    expect(timelineEdit(value, grab, 0)).toEqual([]);
    for (const wrong of [
      { ...grab, timeline: 1 },
      { ...grab, id: 7 },
      { ...grab, id: 1, drag: 'up' as GanttDrag },
      { ...grab, kind: 'mark' as const, drag: 'end' as const },
      { ...grab, kind: 'route' as const },
    ]) {
      expect(timelineEdit(value, wrong, 1)).toBeUndefined();
      expect(timelineEffects(value, wrong)).toBeUndefined();
    }
  });
});

test('what moves along: everything attached, at its own rate', async () => {
  const value = await parse(
    program(`at 0s..4s as intro ${OPS}
at intro.end..intro.end + 2s ${OPS}
at 1s..intro.end * 2 as twice ${OPS}
sequence {
for 1s ${OPS}
}
at 5s.. ${OPS}
mark close at intro.end + 1s
route "a" at 0s
route "b" at twice.end`)
  );
  const grab = { timeline: 0, kind: 'bar' as const, id: 0, drag: 'end' as const };
  expect(timelineEffects(value, grab)).toEqual({
    bars: [
      { start: 0, end: 1 },
      { start: 1, end: 1 },
      { start: 0, end: 2 },
      // After the event before it
      { start: 2, end: 2 },
      { start: 0, end: 0 },
    ],
    routes: [0, 2],
    marks: [1],
  });
  const own = await parse(
    `timeline "T" in "#stage" using raf duration intro.end + 2s { at 0s..4s as intro ${OPS} }`
  );
  expect(timelineEffects(own, grab)?.duration).toBe(1);
});
