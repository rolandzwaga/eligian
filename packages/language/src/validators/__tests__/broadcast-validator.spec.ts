/** What broadcasts an event, and what listens to it (spec 072, phase 4). */
import { beforeAll, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';

let ctx: TestContext;
beforeAll(() => {
  ctx = createTestContext();
});

const CODES = [
  'event-not-heard',
  'event-not-sent',
  'unknown-language',
  'unknown_navigate_target',
  'event_argument_count_mismatch',
  'parameter_type',
  'runtime_operator_operand',
];

async function found(steps: string, before = ''): Promise<string[]> {
  const { diagnostics } = await ctx.parseAndValidate(
    `${before}\ntimeline "main" in "body" using raf { at 0s..1s [ ${steps} ] [] }`
  );
  return diagnostics
    .filter(({ code, data }) => CODES.includes(String(code ?? data?.code)))
    .map(({ message, severity }) => `${severity === 1 ? 'error' : 'warning'}: ${message}`);
}

describe('a broadcast that nobody listens to', () => {
  const ON = 'on event "answered" action onAnswer(text) [ log(text) ]';

  test('a name', async () => {
    expect(await found('broadcastEvent(["a"], "answred")', ON)).toContain(
      "warning: Nothing listens to event 'answred': no 'on event' has it, and it is no event of Eligius. Did you mean: answered?"
    );
    expect(await found('broadcastEvent([1], "timeline-sek-request")')).toEqual([
      expect.stringContaining('Did you mean: timeline-seek-request'),
    ]);
  });

  test('a topic, on either side', async () => {
    const other = ON.replace('"answered"', '"answered" topic "quiz"');
    expect(await found('broadcastEvent(["a"], "answered")', other)).toEqual([
      "warning: Nothing listens to event 'answered' without a topic: 'on event' has it with topic 'quiz'",
      "warning: This never runs: event 'answered' is only broadcast without a topic",
    ]);
    expect(await found('broadcastEvent([1], "timeline-seek-request", "x")')).toEqual([
      "warning: Nothing listens to event 'timeline-seek-request' with topic 'x': the engine has it without a topic",
    ]);
    expect(
      await found('log(1)', 'on event "timeline-play" topic "nav" action a() [ log(1) ]')
    ).toEqual([
      "warning: This never runs: event 'timeline-play' is only broadcast without a topic",
    ]);
  });

  test.each([
    ['what listens', 'broadcastEvent(["a"], "answered")', ON],
    ['a constant', 'broadcastEvent(["a"], @name)', `const name = "answered"\n${ON}`],
    [
      'a topic that is only known while it plays',
      'setOperationData({ t: "a" }) broadcastEvent(["a"], "answered", $operationdata.t)',
      ON.replace('"answered"', '"answered" topic "quiz"'),
    ],
    ['an event of Eligius', 'broadcastEvent([], "timeline-complete")', ''],
  ])('silent: %s', async (_what, steps, before) => {
    expect(await found(steps, before)).toEqual([]);
  });
});

describe('the arguments of a broadcast', () => {
  test.each([
    ['["x"]', "error: Parameter 'position' of event 'timeline-seek-request' expects number"],
    ['[-1]', "error: Parameter 'position' of event 'timeline-seek-request' expects"],
    ['[]', "error: This broadcast of 'timeline-seek-request' has 0 arguments, and the event also"],
  ])('for the engine: %s', async (args, message) => {
    expect(await found(`broadcastEvent(${args}, "timeline-seek-request")`)).toEqual([
      expect.stringContaining(message),
    ]);
  });

  test('for the actions that listen', async () => {
    const before =
      'on event "moved" action onMove(place: { x: number }, by) [ log(place.x) log(by * 2) ]';
    expect(await found('broadcastEvent([{ x: 1 }, 2], "moved")', before)).toEqual([]);
    expect(await found('broadcastEvent([{ y: 1 }, "a"], "moved")', before)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("takes no field 'y'"),
        expect.stringContaining("Parameter 'by' of action 'onMove'"),
      ])
    );
    expect(await found('broadcastEvent([{ x: 1 }], "moved")', before)).toEqual([
      "warning: This broadcast of 'moved' has 1 argument, and action 'onMove' also takes 'by'",
    ]);
  });

  test('through a parameter', async () => {
    const before = 'action jump(to) [ broadcastEvent([to], "timeline-seek-request") ]';
    expect(await found('jump("intro")', before)).toEqual([
      expect.stringContaining("Parameter 'to' of action 'jump'"),
    ]);
    expect(await found('jump(2)', before)).toEqual([]);
  });

  test('an event of Eligius gives its handler types', async () => {
    const before = 'on event "language-change" action onLanguage(code) [ log(code * 2) ]';
    expect(await found('log(1)', before)).toHaveLength(1);
  });
});

describe('languages and timelines', () => {
  const LANGUAGES = 'languages { * "en-US" "English" "nl-NL" "Nederlands" }';
  const USE = 'action use(code) [ broadcastEvent([code], "language-change") ]';

  test('a language that the program does not have', async () => {
    const message =
      "error: The program has no language 'nl-BE', so the engine does nothing. It has: en-US, nl-NL. Did you mean: nl-NL?";
    expect(await found('broadcastEvent(["nl-BE"], "language-change")', LANGUAGES)).toEqual([
      message,
    ]);
    expect(await found('use("nl-BE")', `${LANGUAGES}\n${USE}`)).toEqual([message]);
    expect(await found('on click "p" run use("nl-BE")', `${LANGUAGES}\n${USE}`)).toEqual([message]);
    expect(await found('use("nl-NL")', `${LANGUAGES}\n${USE}`)).toEqual([]);
  });

  test('a timeline that the program does not have', async () => {
    expect(await found('broadcastEvent(["mian", 0], "request-timeline-uri")')).toEqual([
      "error: The program has no timeline 'mian', so the engine does nothing. It has: main. Did you mean: main?",
    ]);
    expect(await found('broadcastEvent(["main"], "request-timeline-uri")')).toEqual([]);
  });
});
