/**
 * Open time ranges: `at <start>.. [ … ] [ … ]` and open stagger items
 * (`stagger 250ms items at <anchor>.. [ … ]`): parsing.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import type { StaggerBlock, TimedEvent } from '../generated/ast.js';
import { createTestContext, type TestContext } from './test-helpers.js';

describe('Open time ranges (parsing)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function parseTimeline(body: string) {
    const document = await ctx.parse(`
      const beat = 2s
      action fadeIn(selector) [ selectElement(selector) addClass("in") ]
      timeline "t" in "#app" using raf {
        at 0s..1s as intro [ log("intro") ]
        ${body}
      }
    `);
    const timeline = document.parseResult.value.statements.find(s => s.$type === 'Timeline');
    return { document, events: timeline?.$type === 'Timeline' ? timeline.events : [] };
  }

  const lastTimedEvent = (events: readonly unknown[]) => events[events.length - 1] as TimedEvent;

  test.each([
    ['inline blocks', 'at 5s.. [ log("a") ] [ log("b") ]'],
    ['inline start block only', 'at 5s.. [ log("a") ]'],
    ['a call right after ..', 'at 5s.. fadeIn("#box")'],
    ['a call right after .. without space', 'at 5s..fadeIn("#box")'],
    ['a label start', 'at intro.start.. [ log("a") ]'],
    ['a label end', 'at intro.end.. [ log("a") ]'],
    ['a label of its own', 'at intro.start.. as keep [ log("a") ]'],
    ['target', 'at 5s.. target "#x" [ addClass("in") ] [ removeClass("in") ]'],
    ['a relative start', 'at +2s.. [ log("a") ]'],
    ['a time constant', 'at @beat.. [ log("a") ]'],
    ['a for loop', 'at 5s.. for (x in ["a"]) { log(x) }'],
    ['an if statement', 'at 5s.. if (true) { log("a") }'],
  ])('%s parses as an open range', async (_name, source) => {
    const { document, events } = await parseTimeline(source);
    expect(document.parseResult.lexerErrors).toEqual([]);
    expect(document.parseResult.parserErrors).toEqual([]);
    const event = lastTimedEvent(events);
    expect(event.$type).toBe('TimedEvent');
    expect(event.timeRange.end).toBeUndefined();
    expect(event.timeRange.duration).toBeUndefined();
  });

  test('a call after .. is the action, not the end time', async () => {
    const { events } = await parseTimeline('at 5s.. fadeIn("#box")');
    const event = lastTimedEvent(events);
    expect(event.action.$type).toBe('OperationCall');
  });

  test('a label after .. is still the end time of a closed range', async () => {
    const { document, events } = await parseTimeline('at 0s..intro.end fadeIn("#box")');
    expect(document.parseResult.parserErrors).toEqual([]);
    const event = lastTimedEvent(events);
    expect(event.timeRange.end?.$type).toBe('EventTimeReference');
    expect(event.action.$type).toBe('OperationCall');
  });

  test('the closed forms are unchanged', async () => {
    const { document, events } = await parseTimeline(`
      at 1s..2s [ log("a") ]
      at 2s for 1s [ log("b") ]
    `);
    expect(document.parseResult.parserErrors).toEqual([]);
    const [, closed, forRange] = events as TimedEvent[];
    expect(closed.timeRange.end).toBeDefined();
    expect(forRange.timeRange.duration).toBeDefined();
  });

  test.each([
    [
      'inline blocks',
      'stagger 250ms ["#a", "#b"] at intro.start + 1.5s.. [ log("a") ] [ log("b") ]',
    ],
    ['inline start block only', 'stagger 250ms ["#a", "#b"] at 2s.. [ log("a") ]'],
    ['a with call', 'stagger 200ms ["#a", "#b"] at intro.end.. with fadeIn("#x")'],
  ])('an open stagger with %s parses', async (_name, source) => {
    const { document, events } = await parseTimeline(source);
    expect(document.parseResult.parserErrors).toEqual([]);
    const stagger = events[events.length - 1] as StaggerBlock;
    expect(stagger.$type).toBe('StaggerBlock');
    expect(stagger.open).toBe(true);
    expect(stagger.duration).toBeUndefined();
  });

  test('closed staggers are unchanged (open is false)', async () => {
    const { document, events } = await parseTimeline(`
      stagger 200ms ["#a"] with fadeIn("#x") for 1s
      stagger 200ms ["#a"] at 3s for 1s [ log("a") ]
    `);
    expect(document.parseResult.parserErrors).toEqual([]);
    for (const stagger of events.slice(1) as StaggerBlock[]) {
      expect(stagger.open).toBe(false);
      expect(stagger.duration).toBeDefined();
    }
  });

  test('a stagger without an anchor cannot be open', async () => {
    const { document } = await parseTimeline('stagger 200ms ["#a"].. [ log("a") ]');
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });

  test('an open stagger has no duration', async () => {
    const { document } = await parseTimeline('stagger 200ms ["#a"] at 2s.. for 1s [ log("a") ]');
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });

  test('open ranges are not allowed in sequences', async () => {
    const document = await ctx.parse(`
      timeline "t" in "#app" using raf {
        sequence { for 2s.. [ log("a") ] }
      }
    `);
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });
});
