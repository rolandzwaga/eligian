/** A value that the engine refuses, through constants, fields, actions and host code (spec 072). */
import { beforeAll, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';

let ctx: TestContext;
beforeAll(() => {
  ctx = createTestContext();
});

const CODES = ['refused-value', 'operation-data-type', 'parameter_type', 'missing-dependency'];

async function found(
  operations: string,
  declarations = ''
): Promise<(readonly [string, string])[]> {
  const { diagnostics } = await ctx.parseAndValidate(`${declarations}
timeline "t" in "body" using raf {
  at 0s..1s [ selectElement("p") ${operations} ] []
}`);
  return diagnostics
    .filter(({ code }) => CODES.includes(String(code)))
    .map(({ message, range }) => {
      const line = `${declarations}\n\n  at 0s..1s [ selectElement("p") ${operations} ] []`;
      return [
        String(message),
        line.split('\n')[range.start.line]?.slice(range.start.character) ?? '',
      ];
    });
}
const messages = async (operations: string, declarations?: string) =>
  (await found(operations, declarations)).map(([message]) => message);

describe('a value that is refused', () => {
  test('in a field, at the field', async () => {
    const [[message, at]] = await found('setElementAttributes({ id: "a", onclick: "x()" })');
    expect(message).toBe(
      `Parameter 'attributes.onclick' of 'setElementAttributes' is refused: an attribute cannot run code. Use: on click "<selector>" run <action>()`
    );
    expect(at).toMatch(/^"x\(\)"/);
  });

  test('in a constant, where it is used', async () => {
    const constant = 'const easing = "easeInQuad"';
    expect(await found('animate({ opacity: 0 }, 5, @easing)', constant)).toEqual([
      [
        expect.stringContaining("there is no easing 'easeInQuad'"),
        expect.stringMatching(/^@easing/),
      ],
    ]);
  });

  test('through actions, also as a field or an item', async () => {
    const actions = `action inner(text: string) [ announceToScreenReader(text) ]
action outer(said: string) [ inner(said) ]
action link(to) [ setElementAttributes({ href: to }) ]
action calculate(n) [ math([1, n], "max") ]
action card(data: { url: string }) [ setElementAttributes({ href: $operationdata.data.url }) ]`;
    expect(
      await messages(
        'outer("") link("javascript:x()") calculate("a") card({ url: "javascript:x()" })',
        actions
      )
    ).toEqual([
      "Parameter 'said' of action 'outer' is refused by 'announceToScreenReader': it is empty",
      expect.stringContaining(
        "Parameter 'to' of action 'link' is refused by 'setElementAttributes'"
      ),
      "Parameter 'n' of action 'calculate', for 'math': 'a' is no number, so there is no result",
      expect.stringContaining("Parameter 'data.url' of action 'card' is refused"),
    ]);
  });

  test('not in a branch that the call does not reach', async () => {
    const action =
      'action say(text: string, aloud: boolean) [ if (aloud) { announceToScreenReader(text) } ]';
    expect(await messages('say("", false)', action)).toEqual([]);
    expect(await messages('say("", true)', action)).toHaveLength(1);
  });

  test('left by an earlier operation', async () => {
    expect(await messages('setOperationData({ date: "soon" }) formatDate("YYYY")')).toEqual([
      "'$operationdata.date' is refused by 'formatDate': 'soon' is no date",
    ]);
    expect(await messages('setOperationData({ arrayData: 5 }) sortArray()')).toEqual([
      "'sortArray' needs a list in '$operationdata.arrayData', which is 5 here",
    ]);
    expect(await messages('getCurrentTime() formatDate("YYYY")')).toEqual([]);
  });

  test('null, where the engine needs something', async () => {
    const action = 'action say(text) [ setElementText(text) ]';
    expect(await messages('setElementText(null) say(null)', action)).toEqual([
      "Parameter 'text' of 'setElementText' is null, but it needs a value",
      "Parameter 'text' of action 'say' is null, but 'text' of 'setElementText' needs a value",
    ]);
  });
});

describe('the small languages in a text', () => {
  const date = 'setOperationData({ date: "2024-01-05" })';
  const text = 'setOperationData({ textContent: "a" })';
  test.each([
    [`${date} formatDate("dd/MM/YYYY")`, "'formatDate' does not know 'dd', only"],
    [`${date} formatDate("DD MMMM")`, "does not know 'MMMM', only"],
    [`${date} formatDate("YYYY-mm-DD")`, "'mm' is the minutes"],
    [`${date} formatDate("summer YYYY")`, "the minutes in the place of 'mm' in 'summer'"],
    ['getElementDimensions("10")', 'does not start with one of + - / *'],
    ['getElementDimensions("+10q")', "'+10q' has more in it than it reads"],
    ['getElementDimensions("+10|h[8-1]")', 'is no ratio: write it as h[ar=8-1]'],
    [`${text} replaceString("/a+/g", "b")`, 'searched as it is, and not as a regular expression'],
    [`${text} replaceText("/[ab]/", "b")`, 'searched as it is, and not as a regular expression'],
    ['validateForm({ a: { pattern: "(" } })', 'it is no regular expression'],
    ['validateForm({ a: { pattern: "/^a$/" } })', 'the slashes are a part of the expression'],
    ['validateForm({ a: { minLength: 5, maxLength: 2 } })', 'no text has 5 characters or more'],
    ['addController("PositionTextController", "{position}")', 'it has no placeholder'],
    ['setElementText("<b>Hi</b>")', "'<b>' is shown as it is written"],
    ['setElementText("a&nbsp;b")', "'&nbsp;' is shown as it is written"],
    ['announceToScreenReader("one<br>two")', "'<br>' is read out as it is written"],
  ])('%s', async (operations, message) => {
    expect(await messages(operations)).toEqual([expect.stringContaining(message)]);
  });

  test.each([
    `${date} formatDate("DD MM YYYY, HH:mm:ss")`,
    `${date} formatDate("YYYY-MM-DDTHH:mm")`,
    `${date} formatDate("HHhmm")`,
    `${date} formatDate("on DD/MM")`,
    'getElementDimensions("*.5h%")',
    'getElementDimensions("+10|w[ar=16-9]")',
    `${text} replaceString("/a/b/", "b")`,
    'validateForm({ a: { pattern: "^/a/$", minLength: 2, maxLength: 2 } })',
    'addController("PositionTextController", "{{ position }} of {{duration}}")',
    'setElementText("the <div> element, if a < b && b > c")',
  ])('not %s', async operations => {
    expect(await messages(operations)).toEqual([]);
  });
});

describe('what is not certain stays silent', () => {
  test.each([
    'math(["5", $globaldata.n], "max")',
    'math([1, 2, 3], "hypot")',
    'math([], "random")',
    'animate({ left: "+=10px", top: ["50%", "linear"], opacity: "toggle" }, 500, "swing")',
    'setElementAttributes({ title: "javascript:", href: $globaldata.url })',
    'setOperationData({ filterProperty: "a", filterValue: 1, arrayData: [] }) filterArray()',
    'setOperationData({ textContent: $globaldata.text }) replaceString(" ", "b")',
  ])('%s', async operations => {
    expect(await messages(operations)).toEqual([]);
  });

  test('an easing in a library: its program can have a host module', async () => {
    const { diagnostics } = await ctx.parseAndValidate(
      'library l\naction out() [ selectElement("p") animate({ opacity: 0 }, 5, "easeInQuad") ]'
    );
    expect(diagnostics.filter(({ code }) => code === 'refused-value')).toEqual([]);
  });
});
