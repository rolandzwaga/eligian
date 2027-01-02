/** Times: with a unit as a value, in their limits, and against the length of an event (spec 071, phase 4). */
import { Effect } from 'effect';
import { describe, expect, test } from 'vitest';
import { createTestContext, DiagnosticSeverity } from '../../__tests__/test-helpers.js';
import { transformAST } from '../../compiler/ast-transformer.js';
import { messageText } from '../../utils/diagnostic-message.js';

const ctx = createTestContext();

const CODES = [
  'longer-than-event',
  'parameter-two-units',
  'parameter_type',
  'tween-timing-in-from',
  'time_value_placement',
  'time_constant_misuse',
];

async function findings(source: string, codes = CODES): Promise<string[]> {
  const { diagnostics } = await ctx.parseAndValidate(source);
  return diagnostics
    .filter(({ data, code }) => codes.includes(String(data?.code ?? code)))
    .map(
      ({ severity, message }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'}: ${messageText(message)}`
    );
}

const event = (range: string, steps: string) => `at ${range} [ ${steps} ] [ ]`;
const program = (body: string, before = '') =>
  `${before}\ntimeline "t" in "#stage" using raf { ${body} }`;

const SHOW = 'action show(ms) [ selectElement("#a") animate({ opacity: 1 }, ms) ]';
const ANIMATE = (ms: string) => `selectElement("#a") animate({ opacity: 1 }, ${ms})`;
const TWEEN = (vars: string, from = 'null') => `selectElement("#a") tween(${from}, ${vars})`;

describe('a step that is longer than its event', () => {
  test.each([
    [
      'in an action',
      program('at 0s..1s show(5000)', SHOW),
      "5000 ms is longer than this event (1s); 'animate' in 'show' uses it as its duration",
    ],
    [
      'in the event',
      program(event('1s..2s', ANIMATE('1500'))),
      "1500 ms is longer than this event (1s); 'animate' uses it as its duration",
    ],
    [
      'with a unit',
      program('at 0s..1s show(2s)', SHOW),
      "2s is longer than this event (1s); 'animate' in 'show' uses it as its duration",
    ],
    [
      'with the steps before it',
      program(event('0s..1s', `wait(600) ${ANIMATE('600')}`)),
      "600 ms makes 1.2s with the steps before it, which is longer than this event (1s); 'animate' uses it as its duration",
    ],
    [
      'a tween',
      program(event('0s..1s', TWEEN('{ x: 5, duration: 2 }'))),
      "2s is longer than this event (1s); 'tween' uses it as its duration, and is cut off",
    ],
    [
      'a tween with a delay',
      program(event('0s..1s', TWEEN('{ x: 5, delay: 0.6, duration: 600ms }'))),
      "0.6s makes 1.2s with its delay, which is longer than this event (1s); 'tween' uses it as its duration, and is cut off",
    ],
    [
      'a tween with only from',
      program(event('0s..1s', 'selectElement("#a") tween({ x: 5, duration: 2 })')),
      "2s is longer than this event (1s); 'tween' uses it as its duration, and is cut off",
    ],
    [
      'a field of an argument',
      program(
        'at 0s..1s show({ ms: 5000 })',
        'action show(o) [ selectElement("#a") animate({ opacity: 1 }, $operationdata.o.ms) ]'
      ),
      "5000 ms is longer than this event (1s); 'animate' in 'show' uses it as its duration",
    ],
    [
      'through two actions',
      program('at 0s..1s outer(5000)', `${SHOW}\naction outer(time) [ show(time) ]`),
      "5000 ms is longer than this event (1s); 'animate' in 'show' uses it as its duration",
    ],
    [
      'written in the action',
      program('at 0s..1s slow()', `action slow() [ ${ANIMATE('3000')} ]`),
      "3000 ms is longer than this event (1s); 'animate' in 'slow' uses it as its duration",
    ],
    [
      'in a loop over a known list',
      program(event('0s..1s', `for (x in [1, 2, 3]) { ${ANIMATE('400')} }`)),
      "400 ms makes 1.2s with the steps before it, which is longer than this event (1s); 'animate' uses it as its duration",
    ],
    [
      'in a sequence',
      program('sequence { show(5000) for 1s }', SHOW),
      "5000 ms is longer than this event (1s); 'animate' in 'show' uses it as its duration",
    ],
    [
      'in a stagger',
      program(
        'stagger 100ms ["#a", "#b"] with reveal(3000) for 1s',
        'action reveal(el, ms) [ selectElement(el) animate({ opacity: 1 }, ms) ]'
      ),
      "3000 ms is longer than this event (1s); 'animate' in 'reveal' uses it as its duration",
    ],
    [
      'on one of two ways',
      program('at 0s..1s f(5000)', `action f(ms) [ if ($globaldata.slow) { ${ANIMATE('ms')} } ]`),
      "5000 ms is longer than this event (1s); 'animate' in 'f' uses it as its duration",
    ],
  ])('%s', async (_, source, message) => {
    expect(await findings(source)).toEqual([`warning: ${message}`]);
  });

  test.each([
    ['one that fits', program('at 0s..1s show(1000)', SHOW)],
    ['an open range', program('at 0s.. [ selectElement("#a") animate({ opacity: 1 }, 9000) ] [ ]')],
    ['the end of an event', program(`at 0s..1s [ ] [ ${ANIMATE('9000')} ]`)],
    ['on enter', program(`on enter [ ${ANIMATE('9000')} ] at 0s..1s [ ] [ ]`)],
    ['a value that is not known', program(event('0s..1s', ANIMATE('$globaldata.ms')))],
    [
      'a way that is not taken',
      program(
        'at 0s..1s f(5000, "off")',
        `action f(ms, mode) [ if (mode != "off") { ${ANIMATE('ms')} } ]`
      ),
    ],
    [
      'the shortest of two ways',
      program(
        event('0s..1s', `if ($globaldata.a) { wait(900) } else { wait(100) } ${ANIMATE('600')}`)
      ),
    ],
    [
      'a loop over an unknown list',
      program(
        event('0s..1s', `for (x in $globaldata.list) { ${ANIMATE('900')} } ${ANIMATE('900')}`)
      ),
    ],
    ['a tween without a duration', program(event('0s..1s', TWEEN('{ x: 5 }')))],
    [
      'tweens after each other',
      program(
        event('0s..1s', `${TWEEN('{ x: 5, duration: 0.9 }')} ${TWEEN('{ y: 5, duration: 0.9 }')}`)
      ),
    ],
    ['tenths', program(event('0s..0.3s', `wait(100) ${ANIMATE('200')}`))],
  ])('silent: %s', async (_, source) => {
    expect(await findings(source)).toEqual([]);
  });

  test('is kept by eligian-ignore, and goes with the setting', async () => {
    const source = program(`// eligian-ignore longer-than-event\nat 0s..1s show(5000)`, SHOW);
    expect(await findings(source)).toEqual([]);
    ctx.services.Eligian.validation.Settings.types = false;
    expect(await findings(program('at 0s..1s show(5000)', SHOW))).toEqual([]);
    ctx.services.Eligian.validation.Settings.types = true;
  });
});

describe('a time with a unit as a value', () => {
  test.each([
    ['milliseconds', program('at 0s..1s show(500ms)', SHOW)],
    ['a constant', program('at 0s..1s show(@beat)', `const beat = 1s\n${SHOW}`)],
    ['a sum', program('at 0s..1s show(@beat / 2 + 100ms)', `const beat = 1s\n${SHOW}`)],
    ['the seconds of a tween', program(event('0s..1s', TWEEN('{ x: 5, duration: 500ms }')))],
    ['in the action itself', program('at 0s..1s f()', `action f() [ ${ANIMATE('1s')} ]`)],
  ])('%s', async (_, source) => {
    expect(await findings(source)).toEqual([]);
  });

  test.each([
    ['the log', 'log(2s)', 'time_value_placement'],
    ['a condition', 'if (2s > 1) { log("x") }', 'time_value_placement'],
    ['a text', 'selectElement("#a") setElementContent(@beat)', 'time_constant_misuse'],
    ['data', 'setData({ "globaldata.x": 500ms })', 'time_value_placement'],
  ])('an error in %s', async (_, steps, code) => {
    const source = program(event('0s..1s', steps), 'const beat = 1s');
    expect(await findings(source, [code])).toEqual([expect.stringContaining('error: ')]);
  });

  const compiled = async (source: string): Promise<string> => {
    const { parseResult } = await ctx.parse(source);
    const { config } = await Effect.runPromise(transformAST(parseResult.value as never));
    return JSON.stringify(config);
  };

  test.each([
    ['milliseconds', program(event('0s..9s', ANIMATE('1.1s'))), '"animationDuration":1100'],
    [
      'a sum',
      program(event('0s..9s', ANIMATE('@beat * 2 + 500ms')), 'const beat = 1s'),
      '"animationDuration":2500',
    ],
    ['seconds', program(event('0s..9s', TWEEN('{ x: 5, duration: 500ms }'))), '"duration":0.5'],
    [
      'through an action',
      program('at 0s..9s show(@beat)', `const beat = 1s\n${SHOW}`),
      '"ms":1000',
    ],
    [
      'of an interaction',
      program(`on enter [ on click "#b" run show(500ms) ] at 0s..9s [ ] [ ]`, SHOW),
      '500',
    ],
    [
      'the items of a stagger',
      program('stagger 1s [500ms, 1s] with show() for 2s', SHOW),
      '"ms":500',
    ],
  ])('compiles to %s', async (_, source, expected) => {
    expect(await findings(source)).toEqual([]);
    expect(await compiled(source)).toContain(expected);
  });

  test('no parameter is milliseconds and seconds', async () => {
    const both = (rest: string) => `action f(t, mode) [ selectElement("#a") ${rest} ]`;
    const message =
      "error: Parameter 't' has two units: 'animate' takes it as milliseconds ('animationDuration') and 'tween' as seconds ('to.duration'). Give each its own parameter";
    expect(
      await findings(
        program(
          'at 0s..9s f($globaldata.t, "a")',
          both('animate({ opacity: 1 }, t) tween(null, { x: 5, duration: t })')
        )
      )
    ).toEqual([message]);
    expect(
      await findings(
        program(
          'at 0s..9s f(500ms, "a")',
          both(
            'if (mode == "a") { animate({ opacity: 1 }, t) } else { tween(null, { x: 5, duration: t }) }'
          )
        )
      )
    ).toEqual([]);
  });
});

describe('the limits of a number', () => {
  test.each([
    [
      'where the engine does nothing with it',
      event('0s..1s', 'splitString(",", -1, "a,b")'),
      /^error: .*expects a number of 0 or more; got -1$/,
    ],
    [
      'where it takes another value',
      event('0s..1s', 'wait(-5)'),
      /^warning: .*expects a number between 0 and 2147483647 \(milliseconds\); got -5$/,
    ],
    [
      'with a sum of numbers',
      event('0s..1s', 'substringText(2 - 5, 2, "abc")'),
      /^warning: .*; got -3$/,
    ],
  ])('%s', async (_, body, message) => {
    expect(await findings(program(body))).toEqual([expect.stringMatching(message)]);
  });

  test('through an action', async () => {
    expect(await findings(program('at 0s..1s show(-5)', SHOW))).toEqual([
      "warning: Parameter 'ms' of action 'show' gets -5, but 'animationDuration' of 'animate' expects a number of 0 or more (milliseconds)",
    ]);
  });

  test('once for a tween', async () => {
    const source = program(event('0s..1s', TWEEN('{ x: 5, duration: -1 }')));
    expect(await findings(source)).toHaveLength(1);
  });
});
