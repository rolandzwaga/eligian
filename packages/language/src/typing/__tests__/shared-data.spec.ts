/** What is set in one place and read in another: global data, variables, the storage (spec 072). */
import { beforeAll, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';

let ctx: TestContext;
beforeAll(() => {
  ctx = createTestContext();
});

const CODES = [
  'global-data-not-set',
  'variable-not-set',
  'storage-key-not-saved',
  'unknown-field',
  'operation-data-not-set',
  'runtime_operator_operand',
  'parameter_type',
  'invalid_parameter_count',
];

async function found(source: string): Promise<string[]> {
  const { diagnostics } = await ctx.parseAndValidate(source);
  return diagnostics
    .filter(({ code, data }) => CODES.includes(String(code ?? data?.code)))
    .map(({ message, severity }) => `${severity === 1 ? 'error' : 'warning'}: ${message}`);
}
const timeline = (events: string) => `timeline "t" in "body" using raf {\n${events}\n}`;
const SET = 'setData({ "$globaldata.late": 1 })';
const READ = 'log($globaldata.late)';

describe('global data that nothing sets', () => {
  test.each([
    ['a value', 'log($globaldata.nope)'],
    ['a condition', 'if ($globaldata.nope == 1) { log(1) }'],
    ['the text of a when', 'when("$globaldata.nope == 1") log(1) endWhen()'],
    ['a text that the engine reads', 'log("$globaldata.nope")'],
    ['a field of it is written', 'setData({ "$globaldata.nope.a": 1 })'],
    ['a copy of it', 'addGlobalsToOperation(["nope"])'],
  ])('%s', async (_what, operations) => {
    expect(await found(timeline(`at 0s..1s [ ${operations} ] []`))).toEqual([
      `error: Nothing in this program sets '$globaldata.nope'. Set it with setData({ "$globaldata.nope": … })`,
    ]);
  });

  test('a name that looks like it, and a constant', async () => {
    const source = `const size = 5\n${timeline('at 0s..1s [ setData({ "$globaldata.score": 1 }) log($globaldata.scoer) log($globaldata.size) ] []')}`;
    expect(await found(source)).toEqual([
      "error: Nothing in this program sets '$globaldata.scoer'. Did you mean: score?",
      "error: Nothing in this program sets '$globaldata.size'. 'size' is a constant: write @size",
    ]);
  });

  test.each([
    ['setGlobalData', 'setOperationData({ a: 1 }) setGlobalData(["a"]) log($globaldata.a)'],
    [
      'names that are not known',
      'loadJson("./x.json") setGlobalData($operationdata.json) log($globaldata.a)',
    ],
    ['a constant that is global data', 'log($globaldata.list)'],
  ])('silent: %s', async (_what, operations) => {
    const source = `const list = [$globaldata.b]\n${timeline(`on enter [ setData({ "$globaldata.b": 1 }) ]\nat 0s..1s [ ${operations} ] []`)}`;
    expect(await found(source)).toEqual([]);
  });
});

describe('the type of global data', () => {
  test('by what sets it', async () => {
    const set = 'setData({ "$globaldata.user": { name: "x" }, "$globaldata.n": 1 })';
    const more = 'setOperationData({ word: "a" }) setGlobalData(["word"])';
    const reads =
      'log($globaldata.user.nme) log($globaldata.word * 2) log($globaldata.n * 2) wait($globaldata.user.name)';
    expect(await found(timeline(`at 0s..1s [ ${set} ${more} ${reads} ] []`))).toEqual([
      expect.stringContaining("There is no field 'nme' in this value"),
      expect.stringContaining('error:'),
      expect.stringContaining("'milliseconds'"),
    ]);
  });

  test.each([
    [
      'a counter',
      'setData({ "$globaldata.n": 0 }) setData({ "$globaldata.n": $globaldata.n + 1 })',
    ],
    [
      'more than one value',
      'setData({ "$globaldata.a": 1 }) setData({ "$globaldata.a": "b" }) log($globaldata.a * 2)',
    ],
    [
      'a field that comes later',
      'setData({ "$globaldata.u": { a: 1 } }) setData({ "$globaldata.u.b": 2 }) log($globaldata.u.b)',
    ],
  ])('silent: %s', async (_what, operations) => {
    expect(await found(timeline(`at 0s..1s [ ${operations} ] []`))).toEqual([]);
  });
});

describe('global data that is certainly set later', () => {
  test.each([
    ['in the same block', `at 0s..1s [ ${READ} ${SET} ] []`, 'further on in the same block'],
    ['in a later event', `at 0s..1s [ ${READ} ] []\nat 5s..6s [ ${SET} ] []`, 'at 5s'],
    ['at the end', `at 0s..1s [ ${READ} ] [ ${SET} ]`, 'at 1s'],
    ['by an action', 'at 0s..1s show()\nat 5s..6s store()', 'at 5s'],
  ])('%s', async (_what, events, when) => {
    const actions = events.includes('show()')
      ? `action show() [ ${READ} ]\naction store() [ ${SET} ]\n`
      : '';
    const [message, ...others] = await found(actions + timeline(events));
    expect(others).toEqual([]);
    expect(message).toMatch(/^warning: '\$globaldata\.late'.* has no value yet at 0s/);
    expect(message).toContain(when);
  });

  test.each([
    ['set before', `at 0s..1s [ ${SET} ${READ} ] []`],
    ['in an if', `at 0s..1s [ if ($globaldata.late) { ${READ} } ${SET} ] []`],
    ['on enter', `on enter [ ${SET} ]\nat 0s..1s [ ${READ} ] []`],
    [
      'by a click',
      `on enter [ on click "p" run store() ]\nat 0s..1s [ ${READ} ] []\nat 5s..6s store()`,
    ],
    ['also earlier', `at 0s..1s store()\nat 1s..2s [ ${READ} ] []\nat 5s..6s store()`],
  ])('silent: %s', async (_what, events) => {
    expect(await found(`action store() [ ${SET} ]\n${timeline(events)}`)).toEqual([]);
  });

  test('silent: by an event, or in another timeline', async () => {
    const source = `on event "x" action store() [ ${SET} ]\n${timeline(`at 0s..1s [ ${READ} ] []\nat 5s..6s [ ${SET} ] []`)}`;
    expect(await found(source)).toEqual([]);
    const other = `timeline "u" in "body" using raf { at 5s..6s [ ${SET} ] [] }`;
    expect(await found(`${timeline(`at 0s..1s [ ${READ} ] []`)}\n${other}`)).toEqual([]);
  });
});

describe('startAction', () => {
  const ACT = 'action act(n: number, text: string) [ log(n * 2) log(text) ]\n';
  const start = (data: string) =>
    found(ACT + timeline(`at 0s..1s [ requestAction("act") startAction(${data}) ] []`));

  test('the names and types of the parameters', async () => {
    expect(await start('{ n: 1, text: "a" }')).toEqual([]);
    expect(await start('{ n: 1, txt: "a" }')).toEqual([
      "error: 'startAction' gives action 'act' no 'text'",
      "warning: Action 'act' has no parameter 'txt'. Did you mean: text?",
    ]);
    expect(await start('{ n: "x", text: "a" }')).toHaveLength(1);
  });
});
