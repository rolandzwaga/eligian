/** A selector that matches no element of the layout (spec 071, phase 5; spec 072, phase 5). */
import { beforeAll, describe, expect, test } from 'vitest';
import {
  createTestContext,
  DiagnosticSeverity,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const LAYOUT = '<div id="stage"><div id="a" class="on"></div></div>';

describe('a selector that matches nothing', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** What is said about selectors, each with its severity and line */
  async function findings(program: string, layout: string | null = LAYOUT) {
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['on', 'made', 'item-1'],
      ids: ['stage', 'a', 'runtime', 'row-2'],
    });
    const document = await ctx.parse(`styles "./styles.css"\n${program}`);
    const uri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
    const html = ctx.services.Eligian.html.HTMLRegistry;
    if (layout !== null) {
      html.updateHTMLFile('file:///layout.html', { content: layout });
      html.registerImports(uri, 'file:///layout.html');
    }
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return (document.diagnostics ?? []).map(d => ({
      code: d.code,
      severity: d.severity === DiagnosticSeverity.Error ? 'error' : 'warning',
      line: d.range.start.line,
      message: messageText(d.message),
    }));
  }

  /** `error 3: #runtime`, for what is not in the layout */
  async function missing(program: string, layout?: string | null) {
    const found = await findings(program, layout);
    expect(found.filter(({ code }) => code !== 'selector_not_in_layout')).toEqual([]);
    return found.map(
      ({ severity, line, message }) =>
        `${severity} ${line}: ${/(?:matches '(.+)'$|^'([^']+)' is not)/.exec(message)?.slice(1).join('')}`
    );
  }

  const inEvent = (steps: string) =>
    `timeline "t" in "#stage" using raf { at 0s..1s [ ${steps} ] [ ] }`;

  const PROGRAM = `action show(sel) [ selectElement(sel) addClass("on") ]
timeline "t" in "#stage" using raf {
  at 0s..1s target "#runtime" [ addClass("on") ]
  at 1s..2s show(".made")
  at 2s..3s show("#a")
  at 3s..4s [ selectElement("#runtime") ]
}`;

  test('ids and classes, also through action parameters', async () => {
    expect(await missing(PROGRAM)).toEqual([
      'error 3: #runtime',
      'error 4: .made',
      'error 6: #runtime',
    ]);
  });

  test('nothing to compare with without a layout', async () => {
    expect(await missing(PROGRAM, null)).toEqual([]);
  });

  const ADDS = PROGRAM.replace(
    'raf {',
    'raf { on leave [ selectElement("#a") setElementContent("<i></i>") ]'
  );

  test('a warning when the program puts other elements in the page, which has a setting', async () => {
    expect(await missing(ADDS)).toEqual([
      'warning 3: #runtime',
      'warning 4: .made',
      'warning 6: #runtime',
    ]);
    const { Settings } = ctx.services.Eligian.validation;
    Settings.types = false;
    expect(await missing(ADDS)).toEqual([]);
    Settings.types = true;
  });

  test.each([
    [
      'a class that the program sets',
      'selectElement("#a") addClass("made") selectElement(".made")',
    ],
    [
      'an element that the program makes',
      'selectElement("#a") createElement("b", "", { id: "runtime" }) setElementContent($operationdata.template) selectElement("#runtime")',
    ],
    [
      'HTML in a text',
      `selectElement("#a") setElementContent("<b id='runtime'></b>") selectElement("#runtime")`,
    ],
    [
      'a name that is put together',
      `for (i in [1, 2]) { selectElement("#a") setElementContent("<b id='row-" + @@i + "'></b>") } selectElement("#row-2")`,
    ],
  ])('silent: %s', async (_, steps) => {
    expect(await missing(inEvent(steps))).toEqual([]);
  });

  const LIST =
    '<div id="stage"><div id="a" class="on"></div><ul><li class="item-1" data-n="1">x</li><li>y</li></ul></div>';

  test.each([
    'table',
    '#a > .item-1',
    'p.on',
    'li:nth-child(3)',
    'li:eq(2)',
    '[data-m]',
    "[data-n='2']",
    'ul + #a',
    'body',
    '#a, table',
  ])('no element: %s', async selector => {
    const found = await missing(inEvent(`selectElement("${selector}") addClass("on")`), LIST);
    expect(found).toEqual(selector.startsWith('#a,') ? [] : [`error 1: ${selector}`]);
  });

  test.each([
    'li',
    'ul > .item-1',
    'div.on',
    'li:nth-child(2)',
    'li:eq(1)',
    'li:first',
    'li:visible',
    '[data-n]',
    "[aria-pressed='true']",
    'li[hidden]',
    '#a + ul',
    'body #a',
    ':root .on',
  ])('an element, or maybe: %s', async selector => {
    expect(await missing(inEvent(`selectElement("${selector}") addClass("on")`), LIST)).toEqual([]);
  });

  test('what the program changes is left out of the selector', async () => {
    const reparent = 'selectElement(".item-1") reparentElement("#a")';
    expect(await missing(inEvent(`${reparent} selectElement("#a > .item-1")`), LIST)).toEqual([]);
    const remove = 'selectElement("#a") removeElement()';
    expect(await missing(inEvent(`${remove} selectElement("ul:first-child")`), LIST)).toEqual([]);
    const add = 'selectElement("#a") setElementContent("<table></table>")';
    expect(await missing(inEvent(`${add} selectElement("table") selectElement("ol")`))).toEqual([
      'warning 1: ol',
    ]);
  });

  test('inside the element that is selected', async () => {
    const within = (root: string, selector: string) =>
      missing(inEvent(`selectElement("${root}") selectElement("${selector}", true)`), LIST);
    expect(await within('#a', 'li')).toEqual(['error 1: li']);
    expect(await within('ul', 'li')).toEqual([]);
  });

  test('a selector that is put together', async () => {
    const messages = async (program: string) =>
      (await findings(program)).map(({ severity, message }) => `${severity}: ${message}`);
    const act = (parameter: string, steps: string, argument: string) =>
      `action act(${parameter}) [ ${steps} ]\ntimeline "t" in "#stage" using raf { at 0s..1s act(${argument}) }`;

    expect(
      await messages(act('n: number', 'selectElement("#row-" + n) addClass("item-" + n)', '3'))
    ).toEqual([
      "error: Unknown CSS ID in selector: 'row-3'. Did you mean: row-2?",
      "error: Unknown CSS class: 'item-3'. Did you mean: item-1?",
    ]);
    const unknown = act(
      'n',
      'setData({ "$globaldata.n": 1 }) selectElement("#card-" + n) addClass("item-" + n)',
      '$globaldata.n'
    );
    expect((await messages(unknown)).filter(each => each.includes('CSS'))).toEqual([
      "warning: Unknown CSS ID in selector: nothing starts with 'card-'.",
    ]);
  });
});
