/** The kind of element that an operation or controller gets, and the fields of a form (spec 071, phase 5). */
import { beforeAll, describe, expect, test } from 'vitest';
import {
  createTestContext,
  DiagnosticSeverity,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { OPERATION_REGISTRY } from '../../compiler/operations/registry.generated.js';
import { CONTROLLERS } from '../../completion/metadata/controllers.generated.js';
import { messageText } from '../../utils/diagnostic-message.js';
import { ELEMENT_KINDS } from '../element-kinds.js';

const LAYOUT = `<div id="stage">
  <div id="a" class="x"></div>
  <p id="p" class="x"></p>
  <button id="b"></button>
  <form id="f"><input name="email"><textarea name="text"></textarea></form>
  <select name="topic" form="f"></select>
  <input id="slider" type="range">
  <input id="plain">
  <div id="langs"><button value="en"></button></div>
  <div id="tab" tabindex="0"></div>
  <img id="img" alt="">
</div>`;

describe('elements', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function findings(source: string): Promise<string[]> {
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['on', 'x'],
      ids: ['stage', 'a', 'b', 'f', 'p', 'slider', 'plain', 'langs', 'tab', 'img'],
    });
    const document = await ctx.parse(`styles "./styles.css"\n${source}`);
    const uri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
    const html = ctx.services.Eligian.html.HTMLRegistry;
    html.updateHTMLFile('file:///layout.html', { content: LAYOUT });
    html.registerImports(uri, 'file:///layout.html');
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return (document.diagnostics ?? [])
      .filter(({ severity }) => severity !== undefined && severity <= DiagnosticSeverity.Warning)
      .map(
        ({ severity, message, range }) =>
          `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} at '${document.textDocument.getText(range)}': ${messageText(message)}`
      );
  }

  const event = (steps: string, before = '') =>
    `${before}\ntimeline "t" in "#stage" using raf { at 0s..1s [ ${steps} ] [ ] }`;
  const NO_FORM = (selector: string, element: string, action = '') =>
    `'${selector}' is ${element}, but 'getFormData'${action} needs a <form>`;
  const READ = 'action read() [ getFormData() ]';
  const READ_OF = 'action read(sel) [ selectElement(sel) getFormData() ]';

  test.each([
    ['a step', event('selectElement("#a") getFormData()'), '"#a"', NO_FORM('#a', 'a <div>')],
    [
      'more than one kind',
      event('selectElement(".x") getFormData()'),
      '".x"',
      NO_FORM('.x', 'a <div> or a <p>'),
    ],
    ['with', event('with "#a" { getFormData() }'), '"#a"', NO_FORM('#a', 'a <div>')],
    [
      'what comes after with',
      event('with "#a" { } getFormData()'),
      '"#a"',
      NO_FORM('#a', 'a <div>'),
    ],
    [
      'target',
      'timeline "t" in "#stage" using raf { at 0s..1s target "#a" [ getFormData() ] [ ] }',
      '"#a"',
      NO_FORM('#a', 'a <div>'),
    ],
    ['a parameter', event('read("#a")', READ_OF), '"#a"', NO_FORM('#a', 'a <div>', " in 'read'")],
    [
      'the selection of the caller',
      event('selectElement("#a") read()', READ),
      '"#a"',
      NO_FORM('#a', 'a <div>', " in 'read'"),
    ],
    [
      'a stagger',
      `${READ_OF}\ntimeline "t" in "#stage" using raf { stagger 1s ["#f", "#a"] with read() for 1s }`,
      '"#a"',
      NO_FORM('#a', 'a <div>', " in 'read'"),
    ],
    [
      'a click',
      event('on click "#b" run read("#a")', READ_OF),
      '"#a"',
      NO_FORM('#a', 'a <div>', " in 'read'"),
    ],
    [
      'one of two ways',
      event(
        'if ($globaldata.x) { selectElement("#a") } else { selectElement("#f") } getFormData()'
      ),
      '"#a"',
      NO_FORM('#a', 'a <div>'),
    ],
    [
      'the second round of a loop',
      event('selectElement("#f") for (x in [1, 2]) { getFormData() selectElement("#a") }'),
      '"#a"',
      NO_FORM('#a', 'a <div>'),
    ],
    [
      'content',
      event('selectElement("#img") setElementText("x")'),
      '"#img"',
      "'#img' is an <img>, but 'setElementText' needs an element that can have content",
    ],
    [
      'the focus',
      event('selectElement("#a") setFocus()'),
      '"#a"',
      "'#a' is a <div>, but 'setFocus' needs an element that can have the focus (a field, a button, a link, or one with tabindex)",
    ],
    [
      'a controller',
      event('selectElement("#plain") addController("ScrubberController")'),
      '"#plain"',
      `'#plain' is an <input>, but 'ScrubberController' needs a slider, <input type="range">`,
    ],
  ])('%s', async (_, source, at, message) => {
    expect((await findings(source)).filter(each => each.includes(', but '))).toEqual([
      `error at '${at}': ${message}`,
    ]);
  });

  test('in an action that nothing calls', async () => {
    expect(
      await findings(
        'action f() [ selectElement("#a") getFormData() ]\ntimeline "t" in "#stage" using raf { at 0s..1s [ log("x") ] [ ] }'
      )
    ).toEqual([`error at '"#a"': ${NO_FORM('#a', 'a <div>', " in 'f'")}`]);
  });

  test.each([
    ['the right kind', 'selectElement("#f") getFormData()'],
    ['one of the elements is right', 'selectElement("#a, #f") getFormData()'],
    ['a slider', 'selectElement("#slider") addController("ScrubberController")'],
    ['buttons', 'selectElement("#langs") addController("LanguageController")'],
    ['tabindex', 'selectElement("#tab") setFocus()'],
    [
      'tabindex that the program sets',
      'selectElement("#a") setElementAttributes({ tabindex: 0 }) setFocus()',
    ],
    ['another selection', 'selectElement("#a") addClass("on") selectElement("#f") getFormData()'],
    [
      'a selector that is not known',
      'loadJson("https://a.b/c.json") setData({ "$globaldata.sel": $operationdata.json }) selectElement($globaldata.sel) getFormData()',
    ],
    [
      'an element that the program makes',
      `selectElement("#a") setElementContent("<form class='x'></form>") selectElement(".x") getFormData()`,
    ],
  ])('silent: %s', async (_, steps) => {
    expect((await findings(event(steps))).filter(each => each.startsWith('error'))).toEqual([]);
  });

  test('the fields of a form', async () => {
    expect(
      await findings(
        event(
          'selectElement("#f") validateForm({ emial: { required: true }, topic: { required: true } }) getFormData() log($operationdata.formData.emial) log($operationdata.formData.text)'
        )
      )
    ).toEqual([
      expect.stringMatching(
        /^warning at .*The form '#f' has no field 'emial'\. Did you mean: email\?$/
      ),
      expect.stringMatching(/^warning at 'emial': .*emial.*Did you mean: email\?$/),
    ]);
  });

  test('every kind of element has words for it', () => {
    const asking = [...Object.values(OPERATION_REGISTRY), ...CONTROLLERS].flatMap(each =>
      each.element ? ['systemName' in each ? each.systemName : each.name] : []
    );
    expect(Object.keys(ELEMENT_KINDS).sort()).toEqual([...asking].sort());
  });
});
