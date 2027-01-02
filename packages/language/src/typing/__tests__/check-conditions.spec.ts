/** Conditions that are always the same, and values that are never equal (spec 072, phase 7). */
import { beforeAll, describe, expect, test } from 'vitest';
import {
  createTestContext,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const LAYOUT = `<div id="stage"><form id="form">
<input id="name" name="name"><input id="age" name="age" type="number">
<input id="ok" name="ok" type="checkbox">
<input class="size" name="size" type="radio" value="s"><input class="size" name="size" type="radio" value="l">
<select id="color" name="color"><option value="red">Red</option><option>Blue</option></select>
<select id="many" name="many" multiple><option>a</option></select>
</form></div>`;

describe('conditions and calculations', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function findings(source: string): Promise<string[]> {
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['size'],
      ids: ['stage', 'form', 'name', 'age', 'ok', 'color', 'many'],
    });
    const document = await ctx.parse(`styles "./styles.css"\n${source}`);
    const uri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
    const html = ctx.services.Eligian.html.HTMLRegistry;
    html.updateHTMLFile('file:///layout.html', { content: LAYOUT });
    html.registerImports(uri, 'file:///layout.html');
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return (document.diagnostics ?? []).map(
      ({ code, data, message }) => `${code ?? data.code}: ${messageText(message)}`
    );
  }

  const TIMELINE = 'timeline "t" in "#stage" using raf { at 0s..1s [ log(1) ] [ ] }';
  const inAction = (parameters: string, steps: string) =>
    findings(`action act(${parameters}) [ ${steps} ]\n${TIMELINE}`);
  const inEvent = (steps: string, before = '') =>
    findings(`${before}\ntimeline "t" in "#stage" using raf { at 0s..1s [ ${steps} ] [ ] }`);
  const ofForm = (condition: string) =>
    inEvent(
      `selectElement("#form") getFormData() if (${condition.replace(/form\./g, '$operationdata.formData.')}) { log(1) }`
    );

  test.each([
    ['never', 'n > 5 && n < 3', 'This condition is never true: what is in the block never runs'],
    ['always', 'n != 3 || n != 4', "This condition is always true: the 'if' is not needed"],
  ])('a condition that is %s true', async (_name, condition, message) => {
    expect(await inAction('n: number', `if (${condition}) { log(1) }`)).toEqual([
      `condition-always-same: ${message}`,
    ]);
  });

  test('what an `if` around it or before it says', async () => {
    const why = ", because of the 'if' around or before it";
    expect(
      await inAction('n: number', 'if (n == 1) { log(1) } else if (n == 1) { log(2) }')
    ).toEqual([
      `condition-always-same: This condition is never true${why}: what is in the block never runs`,
    ]);
    expect(await inAction('n: number', 'if (n > 3) { log(0) if (n > 2) { log(1) } }')).toEqual([
      `condition-always-same: This condition is always true${why}: the 'if' is not needed`,
    ]);
  });

  test.each([
    ['a switch of the author', 'n', 'const debug = false if (@debug) { log(1) }'],
    [
      'a switch with something else',
      'n: number',
      'const debug = true if (@debug && n > 2) { log(1) }',
    ],
    ['the rest of a range', 'n', 'if (n > 5) { log(1) } else if (n <= 5) { log(2) }'],
    [
      'global data that an operation between them can change',
      'n',
      'if ($globaldata.x == 1) { setData({ "$globaldata.x": n }) if ($globaldata.x == 2) { log(1) } }',
    ],
    [
      'a parameter that the action changes',
      'n',
      'if (n == 1) { setOperationData({ n: 2 }) if (n == 2) { log(1) } }',
    ],
    ['an item', 'n', 'for (i in [1, 2]) { if (@@i == 1) { log(1) } }'],
    ['texts', 'mode', 'if (mode == "a") { log(1) } else if (mode == "b") { log(2) }'],
    ['a type that is not known', 'v', 'if (v == 3) { log(1) } else if (v == "3") { log(2) }'],
  ])('not for %s', async (_name, parameters, steps) => {
    expect(await inAction(parameters, steps)).toEqual([]);
  });

  test.each([
    ['v: string', 'v == 3', `'v == 3' is never true: it compares a text with a number. Write "3"`],
    [
      'v: boolean',
      'v != "true"',
      `'v != "true"' is always true: it compares true or false with a text. Write true`,
    ],
    [
      'v: number',
      '!v == 3',
      "'!v == 3' is never true: it compares true or false with a number. The '!' comes first: write v != 3",
    ],
    ['v: string', 'v < 3', "'v < 3' compares a text with a number: only two numbers have an order"],
    [
      'v: "big" | "small"',
      'v == "smal"',
      'This is never true: the value is only ever "big", "small", not "smal". Did you mean: small?',
    ],
  ])('%s: %s', async (parameter, condition, message) => {
    expect(await inAction(parameter, `if (${condition}) { log(1) }`)).toEqual([
      `comparison-never-equal: ${message}`,
    ]);
  });

  test('the texts of a form', async () => {
    expect(await ofForm('form.age == 5')).toEqual([
      `comparison-never-equal: '$operationdata.formData.age == 5' is never true: it compares a text with a number. Write "5"`,
    ]);
    expect(await ofForm('form.ok == true')).toHaveLength(1);
    expect(await ofForm('form.size == "m"')).toHaveLength(1);
    expect(await ofForm('form.color == "blue"')).toEqual([
      'comparison-never-equal: This is never true: the value is only ever "red", "Blue", not "blue". Did you mean: Blue?',
    ]);
    for (const condition of [
      'form.age > 5',
      'form.age == "5"',
      'form.ok == "on"',
      'form.size == "l"',
      'form.color == "Blue"',
      'form.many == "b"',
    ]) {
      expect(await ofForm(condition)).toEqual([]);
    }
  });

  test('a text that an action does not know', async () => {
    const act = `action inner(m: string) [ if (m == "big") { log(1) } else if (m == "small") { log(2) } ]
      action act(mode: string) [ inner(mode) ]`;
    expect(await inEvent('act("bgi")', act)).toEqual([
      'comparison-never-equal: \'act\' compares \'mode\' with "big", "small", never with "bgi". Did you mean: big?',
    ]);
    expect(await inEvent('act("big") act("other")', act)).toEqual([]);
  });

  test('a value that a field does not take', async () => {
    const set = (id: string, value: string) =>
      inEvent(`selectElement("${id}") setFormValue(${value})`);
    const cannot = (id: string, value: string) =>
      `refused-value: 'setFormValue' cannot give '${id}' the value ${value}: `;
    expect(await set('#ok', '"yes"')).toEqual([
      `${cannot('#ok', '"yes"')}a checkbox takes true or false, or its own value "on", and is unchecked by another`,
    ]);
    expect(await set('#age', '"abc"')).toEqual([
      `${cannot('#age', '"abc"')}an <input type="number"> only takes a number`,
    ]);
    expect(await set('#color', '"green"')).toEqual([
      `${cannot('#color', '"green"')}its options are "red", "Blue"`,
    ]);
    for (const [id, value] of [
      ['#ok', 'true'],
      ['#ok', '"on"'],
      ['.size', '"l"'],
      ['#age', '"5"'],
      ['#age', '""'],
      ['#color', '"Blue"'],
      ['#name', '"abc"'],
    ]) {
      expect(await set(id, value)).toEqual([]);
    }
  });

  test('dividing by 0', async () => {
    expect(await inAction('n: number', 'log(n / 0)')).toEqual([
      'invalid_constant_expression: Dividing by 0 gives an infinite number',
    ]);
    expect(await inAction('n: number', 'log(n % 0)')).toEqual([
      'invalid_constant_expression: Dividing by 0 gives no number',
    ]);
    const act = 'action act(n: number) [ log(10 / n) ]';
    expect(await inEvent('act(0)', act)).toEqual([
      "refused-value: Parameter 'n' of action 'act': the action divides by it, so this cannot be 0",
    ]);
    const guarded = 'action act(n: number) [ if (n != 0) { log(10 / n) } ]';
    expect(await inEvent('act(0)', guarded)).toEqual([]);
  });

  test('a parameter that is two things', async () => {
    expect(await inAction('items', 'for (i in items) { log(@@i) } log(items * 2)')).toEqual([
      "parameter-two-types: No value of 'items' is right for both: the 'for' that goes through it takes type array, and the operator '*' in it takes type number",
    ]);
    expect(
      await inAction('mode, v', 'if (mode) { for (i in v) { log(@@i) } } else { log(v * 2) }')
    ).toEqual([]);
  });

  test('what never runs', async () => {
    expect(await inAction('n', 'for (i in [1, 2]) { if (@@i == 2) { break log(2) } }')).toEqual([
      "unreachable-operation: This never runs: it comes after a 'break'",
    ]);
    expect(await inAction('n', 'for (i in []) { log(@@i) }')).toEqual([
      'empty-list: This list is empty, so nothing happens for it',
    ]);
    expect(
      await findings(
        'const none = []\ntimeline "t" in "#stage" using raf { stagger 200ms @none for 1s [ log(1) ] [ ] }'
      )
    ).toEqual(['empty-list: This list is empty, so nothing happens for it']);
  });
});
