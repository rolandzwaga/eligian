/** Conditions on values: where they are used, and under which `if` (spec 071, phase 2). */
import { describe, expect, test } from 'vitest';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupDocuments,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const ctx = createTestContext();

async function findings(source: string, code: string): Promise<string[]> {
  const { diagnostics } = await ctx.parseAndValidate(source);
  return diagnostics
    .filter(each => (each.data?.code ?? each.code) === code)
    .map(
      ({ severity, message }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'}: ${messageText(message)}`
    );
}

describe('a use under an `if`', () => {
  const of = (action: string, call: string) =>
    findings(
      `${action}\ntimeline "t" in "#stage" using raf { at 0s..1s ${call} }`,
      'parameter_type'
    );
  const USE = 'selectElement("#a") setElementContent("x", mode)';
  const wrong = [expect.stringContaining('gets "apend"')];

  test.each([
    ['mode != "none"', ''],
    ['mode', ''],
    ['!(mode == "none") && mode != "off"', ''],
    ['n > 3', ', 5'],
    ['n > 3 || $globaldata.always', ', 1'],
    // Known while playing only: on one of the ways it goes wrong
    ['$globaldata.always', ''],
    ['card.kind == "a"', ', $globaldata.card'],
    ['card.kind == "a"', ', { kind: "a" }'],
  ])('`%s` lets the value "apend" through', async (condition, rest) => {
    const parameters = condition.startsWith('card') ? 'mode, card' : rest ? 'mode, n' : 'mode';
    const written = condition.replace('card.', '$operationdata.card.');
    expect(
      await of(`action f(${parameters}) [ if (${written}) { ${USE} } ]`, `f("apend"${rest})`)
    ).toEqual(wrong);
  });

  test.each([
    ['mode != "apend"', ''],
    ['mode == "append"', ''],
    ['!mode', ''],
    ['n > 3', ', 2'],
    ['n > 3 && n < 2', ', $globaldata.n'],
    ['card.kind == "a"', ', { kind: "b" }'],
    // Not there
    ['card.kind == "a"', ', { title: "b" }'],
  ])('`%s` keeps it out, or says nothing certain', async (condition, rest) => {
    const parameters = condition.startsWith('card') ? 'mode, card' : rest ? 'mode, n' : 'mode';
    const written = condition.replace('card.', '$operationdata.card.');
    expect(
      await of(`action f(${parameters}) [ if (${written}) { ${USE} } ]`, `f("apend"${rest})`)
    ).toEqual([]);
  });

  test('the `else` is the opposite', async () => {
    const action = `action f(mode, n) [ if (n == 1) { log("x") } else { ${USE} } ]`;
    expect(await of(action, 'f("apend", 1)')).toEqual([]);
    expect(await of(action, 'f("apend", 2)')).toEqual(wrong);
  });

  test('the conditions of nested actions go together', async () => {
    const actions = `action inner(mode, n) [ if (n > 3) { ${USE} } ]
      action outer(mode, n) [ if (n < 10) { inner(mode, n) } ]`;
    expect(await of(actions, 'outer("apend", 5)')).toEqual(wrong);
    expect(await of(actions, 'outer("apend", 2)')).toEqual([]);
    expect(await of(actions, 'outer("apend", 12)')).toEqual([]);
  });

  test('an item of a `stagger` is a value of its own', async () => {
    const list = await findings(
      `action f(mode) [ if (mode != "none") { ${USE} } ]
       timeline "t" in "#stage" using raf { stagger 1s ["none", "apend", "append"] with f() for 1s }`,
      'parameter_type'
    );
    expect(list).toEqual(wrong);
  });

  test('a call that is never reached has no mistakes', async () => {
    const actions = `action f(mode) [ ${USE} ]
      action g(n) [ if (n > 3 && n < 2) { f("apend") } if (n > 3) { f("apend") } ]`;
    expect(await of(actions, 'g(5)')).toEqual(wrong);
  });

  test('a parameter that the action changes says nothing', async () => {
    const action = `action f(mode, n) [ setOperationData({ n: 5 }) if (n > 3) { ${USE} } ]`;
    expect(await of(action, 'f("apend", 1)')).toEqual([]);
  });
});

describe('the position of `seek` and `navigate … at`', () => {
  const program = (one: string, before = '') => `${before}
timeline "one" in "#stage" using raf { at 1s..3s as intro [ ] [ ] ${one} }
timeline "two" in "#stage" using raf { at 0s..5s as last [ ] [ ] at 9s.. [ ] }`;
  const positions = (one: string, before?: string) =>
    findings(program(one, before), 'position-out-of-range');

  test.each([
    'seek 3s',
    'seek intro.end',
    'seek 0s',
    'navigate "two" at 5s',
    'navigate "two" at last.end',
    'navigate "two"',
    'navigate "three" at 50s',
  ])('`%s` is in the timeline', async verb => {
    expect(await positions(`on enter [ on click "#a" ${verb} ]`)).toEqual([]);
  });

  test.each([
    [
      'seek 99s',
      'error: This seek at 99s lies outside timeline "one" (0s..3s), so it does nothing',
    ],
    [
      'seek intro.start - 2s',
      'error: This seek at -1s lies before the start (0s) of timeline "one", so it does nothing',
    ],
    [
      'navigate "two" at 50s',
      'warning: This navigate at 50s lies outside timeline "two" (0s..5s), so it goes to the end',
    ],
  ])('`%s` is not', async (verb, message) => {
    expect(await positions(`on enter [ on click "#a" ${verb} ]`)).toEqual([message]);
  });

  test('in an action, a seek is wrong when it is in no timeline', async () => {
    const action = (position: string) => `action f() [ on click "#a" seek ${position} ]`;
    expect(await positions('', action('4s'))).toEqual([]);
    expect(await positions('', action('6s'))).toHaveLength(1);
  });

  test('in a library, the program that imports the action has the finding', async () => {
    const documents = await setupDocuments(createTestContextWithMockFS(), [
      {
        content: 'library nav action f() [ on click "#a" seek 6s on click "#b" seek 4s ]',
        uri: 'file:///test/nav.eligian',
      },
      {
        content: program('', 'import { f } from "./nav.eligian"'),
        uri: 'file:///test/main.eligian',
      },
    ]);
    const diagnostics = documents.get('file:///test/main.eligian')?.diagnostics ?? [];
    expect(
      diagnostics
        .filter(each => (each.data?.code ?? each.code) === 'position-out-of-range')
        .map(each => messageText(each.message))
    ).toEqual([expect.stringContaining("(in action 'f',")]);
  });
});
