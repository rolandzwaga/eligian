/**
 * Feature 049: timeline header options `using scroll "<selector>"`, `loop`
 * and `duration <time>`.
 */
import { Effect } from 'effect';
import { beforeAll, describe, expect, test } from 'vitest';
import type { MarkupContent } from 'vscode-languageserver-protocol';
import {
  createTestContext,
  DiagnosticSeverity,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import { messageText } from '../../utils/diagnostic-message.js';
import {
  RELATIVE_DURATION_MESSAGE,
  RELATIVE_STEP_MESSAGE,
  SCROLL_DURATION_REQUIRED_MESSAGE,
} from '../../utils/time-units.js';

describe('timeline header options (Feature 049)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  const EVENTS = 'at 0s..10s [ selectElement("#a") ]';

  async function check(code: string) {
    const { diagnostics, program, document } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    const result = await Effect.runPromise(Effect.result(transformAST(program)));
    const of = (severity: DiagnosticSeverity) =>
      diagnostics.filter(d => d.severity === severity).map(d => messageText(d.message));
    return {
      errors: of(DiagnosticSeverity.Error),
      warnings: of(DiagnosticSeverity.Warning),
      result,
      document,
    };
  }

  async function timelineOf(header: string, events = EVENTS) {
    const { result } = await check(`timeline "t" in ".c" using ${header} { ${events} }`);
    expect(result._tag).toBe('Success');
    if (result._tag !== 'Success') throw new Error('compile failed');
    return result.success.config.timelines[0];
  }

  describe('compiled configuration', () => {
    test('loop is off by default and on with the loop option', async () => {
      expect((await timelineOf('raf')).loop).toBe(false);
      expect((await timelineOf('raf loop')).loop).toBe(true);
    });

    test('an explicit duration replaces the one inferred from the events', async () => {
      expect((await timelineOf('raf')).duration).toBe(10);
      expect((await timelineOf('raf duration 30s')).duration).toBe(30);
      expect((await timelineOf('raf loop duration 2m')).duration).toBe(120);
    });

    test('a scroll timeline is an animation timeline with its own ScrollPositionSource', async () => {
      const timeline = await timelineOf('scroll "#scroller" duration 120s');
      expect(timeline.type).toBe('animation');
      expect(timeline.duration).toBe(120);
      expect(timeline.positionSource).toEqual({
        systemName: 'ScrollPositionSource',
        selector: '#scroller',
        duration: 120,
      });
    });

    test('the scroll element defaults to the timeline container', async () => {
      const timeline = await timelineOf('scroll duration 60s');
      expect(timeline.positionSource).toMatchObject({ selector: '.c', duration: 60 });
    });

    test('a keyboard timeline is an animation timeline with its own KeyboardStepSource', async () => {
      const timeline = await timelineOf('keyboard');
      expect(timeline.type).toBe('animation');
      expect(timeline.uri).toBe('t');
      expect(timeline.duration).toBe(10);
      expect(timeline.positionSource).toEqual({
        systemName: 'KeyboardStepSource',
        duration: 10,
        stepSize: 1,
        largeStepSize: 10,
        wrapNavigation: false,
        verticalMode: 'disabled',
      });
    });

    test('step, loop and duration of a keyboard timeline', async () => {
      const timeline = await timelineOf('keyboard step 250ms loop duration 1m');
      expect(timeline.loop).toBe(true);
      expect(timeline.positionSource).toMatchObject({
        duration: 60,
        stepSize: 0.25,
        largeStepSize: 2.5,
        wrapNavigation: true,
      });
    });

    test('a step may be a time constant', async () => {
      const { errors, result } = await check(
        `const slide = 5s
        timeline "t" in ".c" using keyboard step @slide { ${EVENTS} }`
      );
      expect(errors.filter(e => !e.includes('CSS'))).toEqual([]);
      expect(
        result._tag === 'Success' && result.success.config.timelines[0].positionSource
      ).toMatchObject({
        stepSize: 5,
      });
    });

    test('two or more routes become the places Up and Down go to, in time order', async () => {
      const routes = 'route "a" at 0s route "c" at 8s route "b" at 4s';
      expect((await timelineOf('keyboard', `${EVENTS} ${routes}`)).positionSource).toMatchObject({
        verticalMode: 'chapter-navigation',
        markers: [0, 4, 8],
      });
    });

    test('one route is no place to go between: Up and Down stay with the page', async () => {
      const { positionSource } = await timelineOf('keyboard', `${EVENTS} route "a" at 0s`);
      expect(positionSource).toMatchObject({ verticalMode: 'disabled' });
      expect(positionSource).not.toHaveProperty('markers');
    });
  });

  describe('validation (editor and compiler agree)', () => {
    test('a scroll timeline needs a duration', async () => {
      const { errors, result } = await check(`timeline "t" in ".c" using scroll { ${EVENTS} }`);
      expect(errors).toContain(SCROLL_DURATION_REQUIRED_MESSAGE);
      expect(result._tag).toBe('Failure');
      if (result._tag === 'Failure') {
        expect(result.failure.message).toBe(SCROLL_DURATION_REQUIRED_MESSAGE);
      }
    });

    test('only scroll timelines take a scroll selector', async () => {
      const { errors } = await check(`timeline "t" in ".c" using raf "#scroller" { ${EVENTS} }`);
      expect(
        errors.some(e => e.startsWith('Only scroll timelines take a scroll container selector'))
      ).toBe(true);
    });

    test('only keyboard timelines take a step', async () => {
      const { errors } = await check(`timeline "t" in ".c" using raf step 5s { ${EVENTS} }`);
      expect(errors).toContain(
        "Only keyboard timelines take a step ('using keyboard step 5s'); remove it from this 'raf' timeline"
      );
    });

    test('the step must be greater than 0', async () => {
      const { errors } = await check(`timeline "t" in ".c" using keyboard step 0s { ${EVENTS} }`);
      expect(errors).toContain('The step of a timeline must be greater than 0 (got 0s)');
    });

    test('a relative step is an error, in the compiler too', async () => {
      const { errors, result } = await check(
        `timeline "t" in ".c" using keyboard step +5s { ${EVENTS} }`
      );
      expect(errors).toContain(RELATIVE_STEP_MESSAGE);
      expect(result._tag === 'Failure' && result.failure.message).toBe(RELATIVE_STEP_MESSAGE);
    });

    test('a property chain as step is reported like other time slots', async () => {
      const { errors } = await check(
        `timeline "t" in ".c" using keyboard step $globaldata.len { ${EVENTS} }`
      );
      expect(
        errors.some(e => e.startsWith('Property references are not supported in time expressions'))
      ).toBe(true);
    });

    test.each([
      ['0s', 'Timeline duration must be greater than 0 (got 0s)'],
      ['+5s', RELATIVE_DURATION_MESSAGE],
    ])('duration %s is an error', async (duration, message) => {
      const { errors } = await check(
        `timeline "t" in ".c" using raf duration ${duration} { ${EVENTS} }`
      );
      expect(errors).toContain(message);
    });

    test('a property chain as duration is reported like other time slots', async () => {
      const { errors } = await check(
        `timeline "t" in ".c" using raf duration $globaldata.len { ${EVENTS} }`
      );
      expect(
        errors.some(e => e.startsWith('Property references are not supported in time expressions'))
      ).toBe(true);
    });

    test('an event ending after the explicit duration is a warning', async () => {
      const { warnings, result } = await check(
        `timeline "t" in ".c" using raf duration 5s { ${EVENTS} }`
      );
      expect(warnings).toContainEqual(
        expect.stringMatching(
          /^This event ends at 10s, after the timeline's duration \(5s\), so its end is never reached/
        )
      );
      expect(result._tag).toBe('Success');
    });
  });

  test('keyboard and step stay usable as names, of actions too', async () => {
    const { errors, result } = await check(`
      const keyboard = 500
      action step(step) [ selectElement("#a") wait(step) ]
      timeline "t" in ".c" using raf { at 0s..1s as step step(@keyboard) }
    `);
    expect(errors.filter(e => !e.includes('CSS'))).toEqual([]);
    expect(result._tag).toBe('Success');
  });

  test('hovering a keyboard timeline shows the step', async () => {
    const code = `timeline "Deck" in ".c" using keyboard step 5s { ${EVENTS} }`;
    const { document } = await check(code);
    for (const word of ['using', '5s']) {
      const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
        textDocument: { uri: document.uri.toString() },
        position: document.textDocument.positionAt(code.indexOf(word) + 1),
      });
      expect((hover!.contents as MarkupContent).value).toContain(
        '- **Provider:** keyboard (the arrow keys move 5s)'
      );
    }
  });

  test('loop, duration and scroll stay usable as names', async () => {
    const { errors, result } = await check(`
      action fade(duration, loop, scroll) [ selectElement("#a") wait(duration) ]
      timeline "t" in ".c" using raf { at 0s..1s fade(500, true, 1) }
    `);
    // (no stylesheet is imported here, so CSS diagnostics are expected)
    expect(errors.filter(e => !e.includes('CSS'))).toEqual([]);
    expect(result._tag).toBe('Success');
  });

  test('hovering the timeline header shows provider, duration and loop', async () => {
    const code = `timeline "Story" in ".c" using scroll "#scroller" loop duration 120s { ${EVENTS} }`;
    const { document } = await check(code);
    const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, {
      textDocument: { uri: document.uri.toString() },
      position: document.textDocument.positionAt(code.indexOf('using') + 1),
    });

    expect(hover).toBeDefined();
    const text = (hover!.contents as MarkupContent).value;
    expect(text).toContain('### Timeline "Story"');
    expect(text).toContain('- **Provider:** scroll (`#scroller`)');
    expect(text).toContain('- **Duration:** 120s (explicit)');
    expect(text).toContain('- **Loops:** yes');
  });
});
