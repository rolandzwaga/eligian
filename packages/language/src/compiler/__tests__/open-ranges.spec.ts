/**
 * Open time ranges: `at <start>.. [ … ] [ … ]` and open stagger items
 * (`stagger <delay> <items> at <anchor>.. [ … ]`) compile to timeline actions
 * without an end (Eligius reads a missing end as Infinity). They are not
 * counted in the inferred duration and do not move the "previous event end"
 * of relative times.
 */
import { Effect } from 'effect';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { beforeAll, describe, expect, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import { isTimeline, type Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import { activeTimelineActions, type EligianMap, type EligianMapAction } from '../eligian-map.js';
import { optimize } from '../optimizer.js';
import { resolveTimelineTimes } from '../transformers/time-resolver.js';

const timeline = (body: string, header = '') => `
action show(sel) [ selectElement(sel) addClass("in") ]
endable action pulse(sel) [ selectElement(sel) addClass("on") ] [ selectElement(sel) removeClass("on") ]
timeline "t" in "#stage" using raf${header} {
${body}
}`;

const services = createEligianServices(EmptyFileSystem).Eligian;
const parseProgram = parseHelper<Program>(services);

/** Transformed and optimized (the optimizer keeps actions without an end). */
async function compiledIR(source: string) {
  const document = await parseProgram(source);
  expect(document.parseResult.parserErrors).toEqual([]);
  return Effect.runPromise(
    Effect.flatMap(transformAST(document.parseResult.value), ir => optimize(ir))
  );
}

async function compiled(source: string) {
  return (await compiledIR(source)).config.timelines[0];
}

const durations = (actions: readonly { duration: { start: number; end?: number } }[]) =>
  actions.map(action => action.duration);

describe('open time ranges: compile', () => {
  test('an open range compiles to { start } without an end, with its start and end blocks', async () => {
    const t = await compiled(
      timeline(`
  at 0s..2s [ selectElement("#a") ]
  at 1s.. [ selectElement("#b") addClass("in") ] [ selectElement("#b") removeClass("in") ]`)
    );
    const open = t.timelineActions[1];
    expect(open.duration).toEqual({ start: 1 });
    expect('end' in open.duration).toBe(false);
    expect(open.name).toBe('timeline-action-1-open');
    expect(open.startOperations.map(o => o.systemName)).toEqual(['selectElement', 'addClass']);
    expect(open.endOperations.map(o => o.systemName)).toEqual(['selectElement', 'removeClass']);
  });

  test('the end block is optional; a call, target, for and if work as for closed ranges', async () => {
    const t = await compiled(
      timeline(`
  at 1s.. [ selectElement("#a") ]
  at 2s.. pulse("#b")
  at 3s.. target "#c" [ addClass("in") ] [ removeClass("in") ]
  at 4s.. for (x in ["#a", "#b"]) { selectElement(@@x) }
  at 5s.. if (true) { selectElement("#a") }`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 1 },
      { start: 2 },
      { start: 3 },
      { start: 4 },
      { start: 5 },
    ]);
    expect(t.timelineActions[0].endOperations).toEqual([]);
    // An endable action's end part goes to the end operations
    expect(t.timelineActions[1].endOperations.map(o => o.systemName)).toEqual([
      'requestAction',
      'endAction',
    ]);
    // target selects at the head of both lists
    expect(t.timelineActions[2].startOperations[0].operationData).toEqual({ selector: '#c' });
    expect(t.timelineActions[2].endOperations[0].operationData).toEqual({ selector: '#c' });
  });

  test('open ranges are not counted in the inferred duration', async () => {
    const t = await compiled(
      timeline(`
  at 0s..4s [ selectElement("#a") ]
  at 10s.. [ selectElement("#b") ]`)
    );
    expect(t.duration).toBe(4);
  });

  test('a timeline of open ranges only has duration 0 unless it states one', async () => {
    expect((await compiled(timeline('  at 1s.. [ selectElement("#b") ]'))).duration).toBe(0);
    expect(
      (await compiled(timeline('  at 1s.. [ selectElement("#b") ]', ' duration 30s'))).duration
    ).toBe(30);
  });

  test('a relative time after an open range counts from the last closed event', async () => {
    const t = await compiled(
      timeline(`
  at 0s..3s [ selectElement("#a") ]
  at 5s.. [ selectElement("#b") ]
  at +1s for 2s [ selectElement("#c") ]`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 0, end: 3 },
      { start: 5 },
      { start: 4, end: 6 },
    ]);
  });

  test("an open range's relative start counts from the previous closed event", async () => {
    const t = await compiled(
      timeline(`
  at 0s..3s [ selectElement("#a") ]
  at +1s.. [ selectElement("#b") ]
  at +0s.. [ selectElement("#c") ]`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 0, end: 3 },
      { start: 4 },
      { start: 3 },
    ]);
  });

  test('a sequence and a stagger after an open range start at the last closed end', async () => {
    const t = await compiled(
      timeline(`
  at 0s..2s [ selectElement("#a") ]
  at 1s.. [ selectElement("#b") ]
  sequence { show("#a") for 1s }
  stagger 1s ["#a", "#b"] with show() for 1s`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 0, end: 2 },
      { start: 1 },
      { start: 2, end: 3 },
      { start: 3, end: 4 },
      { start: 4, end: 5 },
    ]);
  });

  test('a label on an open range: label.start resolves', async () => {
    const t = await compiled(
      timeline(`
  at 0s..2s as intro [ selectElement("#a") ]
  at intro.start + 1s.. as keep [ selectElement("#b") ]
  at keep.start + 1s for 1s [ selectElement("#c") ]`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 0, end: 2 },
      { start: 1 },
      { start: 2, end: 3 },
    ]);
  });

  test('label.end of an open range fails to compile with a clear message, without crashing', async () => {
    const document = await parseProgram(
      timeline(`
  at 0s.. as keep [ selectElement("#b") ]
  at keep.end for 1s [ selectElement("#c") ]`)
    );
    const result = await Effect.runPromise(Effect.result(transformAST(document.parseResult.value)));
    expect(result._tag).toBe('Failure');
    expect(JSON.stringify(result)).toContain("'keep' is an open range: it has no end");
  });

  test('a time constant and a relative start compile in open ranges', async () => {
    const t = await compiled(`
const beat = 2s
${timeline(`  at @beat.. [ selectElement("#a") ]
  at +2s.. [ selectElement("#a") ]`)}`);
    expect(durations(t.timelineActions)).toEqual([{ start: 2 }, { start: 2 }]);
  });
});

describe('open stagger items: compile', () => {
  test('inline items: item i starts at anchor + i × delay, without an end', async () => {
    const t = await compiled(
      timeline(`
  at 0s..2s as t1 [ selectElement("#x") ]
  stagger 250ms ["#a", "#b", "#c"] at t1.start + 1.5s.. [ selectElement(@@item) addClass("in") ] [ selectElement(@@item) removeClass("in") ]`)
    );
    const items = t.timelineActions.slice(1);
    expect(durations(items)).toEqual([{ start: 1.5 }, { start: 1.75 }, { start: 2 }]);
    expect(items[1].name).toBe('stagger-inline-1-1.75-open');
    expect(items[1].startOperations[0].operationData).toEqual({ selector: '#b' });
    expect(items[2].endOperations.map(o => o.systemName)).toEqual(['selectElement', 'removeClass']);
    expect(items[2].endOperations[0].operationData).toEqual({ selector: '#c' });
  });

  test('the with form: an endable action ends in the end operations', async () => {
    const t = await compiled(timeline('  stagger 200ms ["#a", "#b"] at 1s.. with pulse()'));
    expect(durations(t.timelineActions)).toEqual([{ start: 1 }, { start: 1.2 }]);
    expect(t.timelineActions[0].endOperations.map(o => o.systemName)).toEqual([
      'requestAction',
      'endAction',
    ]);
  });

  test('open items are not counted in the duration and do not move the previous event end', async () => {
    const t = await compiled(
      timeline(`
  at 0s..3s [ selectElement("#x") ]
  stagger 1s ["#a", "#b"] at 5s.. [ selectElement(@@item) ]
  at +1s for 1s [ selectElement("#x") ]`)
    );
    expect(durations(t.timelineActions)).toEqual([
      { start: 0, end: 3 },
      { start: 5 },
      { start: 6 },
      { start: 4, end: 5 },
    ]);
    expect(t.duration).toBe(5);
  });
});

describe('open ranges: the IDE resolver gives the compiled times', () => {
  let parse: ReturnType<typeof parseHelper<Program>>;

  beforeAll(() => {
    parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
  });

  test('open ranges, open stagger items and the events after them', async () => {
    const source = timeline(`
  at 0s..2s as intro [ selectElement("#a") ]
  at intro.start + 1s.. as keep [ selectElement("#b") ]
  at +1s for 2s [ selectElement("#c") ]
  stagger 250ms ["#a", "#b"] at keep.start.. [ selectElement(@@item) ]
  at +0s.. [ selectElement("#a") ]
  sequence { show("#a") for 1s }`);
    const doc = await parse(source);
    const tl = doc.parseResult.value.statements.find(isTimeline)!;
    const resolved = resolveTimelineTimes(tl);
    const spans = tl.events.flatMap(event =>
      (resolved.events.get(event) ?? []).map(span =>
        span.end === undefined ? { start: span.start } : { start: span.start, end: span.end }
      )
    );
    const t = await compiled(source);
    expect(spans).toEqual(durations(t.timelineActions));
    expect(resolved.duration).toBe(t.duration);
    expect(resolved.duration).toBe(6);
  });
});

describe('open ranges: the live playhead (activeTimelineActions)', () => {
  const action = (name: string, duration: { start: number; end?: number }): EligianMapAction => ({
    name,
    kind: 'timeline',
    timelineUri: 't',
    start: [],
    end: [],
    duration,
  });
  const map: EligianMap = {
    version: 1,
    actions: {
      lifecycle: action('timeline-lifecycle', { start: 0 }),
      closed: action('timeline-action-0-2', { start: 0, end: 2 }),
      open: action('timeline-action-1-open', { start: 1 }),
    },
  };
  const names = (position: number) => activeTimelineActions(map, 't', position).map(a => a.name);

  test('an open range runs from its start on; the lifecycle action is never marked', () => {
    expect(names(0.5)).toEqual(['timeline-action-0-2']);
    expect(names(1.5)).toEqual(['timeline-action-0-2', 'timeline-action-1-open']);
    expect(names(100)).toEqual(['timeline-action-1-open']);
  });
});
