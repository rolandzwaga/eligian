/** What an earlier step of the same block makes impossible (spec 072, phase 6). */
import { beforeAll, describe, expect, test } from 'vitest';
import {
  createTestContext,
  DiagnosticSeverity,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const LAYOUT =
  '<div id="stage"><div id="a" class="x" title="t"></div><div id="b" class="x"></div><ul id="ul"><li class="li">1</li></ul></div>';

describe('earlier steps', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  /** `error element-gone: #a` */
  async function findings(source: string): Promise<string[]> {
    setupCSSRegistry(ctx, 'file:///styles.css', {
      classes: ['on', 'x', 'li'],
      ids: ['stage', 'a', 'b', 'ul'],
    });
    const document = await ctx.parse(`styles "./styles.css"\n${source}`);
    const uri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
    const html = ctx.services.Eligian.html.HTMLRegistry;
    html.updateHTMLFile('file:///layout.html', { content: LAYOUT });
    html.registerImports(uri, 'file:///layout.html');
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    return (document.diagnostics ?? []).map(
      ({ severity, code, message }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} ${code}: ${messageText(message)}`
    );
  }

  const inEvent = (steps: string, before = '') =>
    findings(`${before}\ntimeline "t" in "#stage" using raf { at 0s..1s [ ${steps} ] [ ] }`);

  const REMOVED = "'removeElement' took it out of the page earlier in this block";

  test('an element that was removed', async () => {
    expect(await inEvent('selectElement("#a") removeElement() addClass("on")')).toEqual([
      "warning element-gone: 'addClass' does nothing that can be seen: 'removeElement' took '#a' out of the page earlier in this block",
    ]);
    expect(await inEvent('selectElement("#a") removeElement() selectElement("#a")')).toEqual([
      `error element-gone: '#a' is no longer in the page: ${REMOVED}`,
    ]);
    expect(await inEvent('selectElement("#ul") removeElement() with "li" { log(1) }')).toEqual([
      `error element-gone: 'li' is no longer in the page: ${REMOVED}`,
    ]);
  });

  test('through an action', async () => {
    const remove = 'action remove(sel) [ selectElement(sel) removeElement() ]';
    expect(await inEvent('remove("#a") selectElement("#a")', remove)).toEqual([
      `error element-gone: '#a' is no longer in the page: ${REMOVED}`,
    ]);
    const show = 'action show(sel) [ selectElement(sel) addClass("on") ]';
    expect(await inEvent('remove("#a") show("#a")', `${remove}\n${show}`)).toEqual([
      `error element-gone: '#a' is no longer in the page: ${REMOVED}`,
    ]);
  });

  test('what was in an element that is empty now', async () => {
    expect(await inEvent('selectElement("#ul") setElementText("x") selectElement(".li")')).toEqual([
      "error element-gone: '.li' is no longer in the page: 'setElementText' took everything out of '#ul' earlier in this block",
    ]);
  });

  test.each([
    ['only one of two', 'selectElement("#a") removeElement() selectElement(".x")'],
    ['another element', 'selectElement("#a") removeElement() selectElement("#b") addClass("on")'],
    [
      'in one branch',
      'selectElement("#a") if ($globaldata.v == 1) { removeElement() } addClass("on")',
    ],
    ['in a loop', 'for (s in ["#a", "#b"]) { selectElement(@@s) removeElement() }'],
    [
      'content that is made again',
      'selectElement("#ul") clearElement() setElementContent("<li class=\'li\'></li>") selectElement(".li")',
    ],
    ['what it still gives', 'selectElement("#a") removeElement() getTextContent()'],
    [
      'put in another place',
      'selectElement("#a") removeElement() reparentElement("#b") selectElement("#a")',
    ],
  ])('silent: %s', async (_, steps) => {
    const set = 'on event "timeline-complete" action later() [ setData({ "$globaldata.v": 1 }) ]';
    expect(await inEvent(steps, set)).toEqual([]);
  });

  test('a controller that nothing adds', async () => {
    const remove = (name: string) =>
      inEvent(`selectElement("#a") removeControllerFromElement("${name}")`);
    expect(await remove('ProgressbarController')).toEqual([
      `error controller-not-added: Nothing in this program adds a 'ProgressbarController' to an element. Add it with addController("ProgressbarController", …)`,
    ]);
    expect(
      await inEvent(
        'on click "#a" pause with "#a" { removeControllerFromElement("DOMEventListenerController") }'
      )
    ).toEqual([]);
  });

  test('a controller that is added twice', async () => {
    const add = 'addController("ProgressbarController")';
    expect(await inEvent(`selectElement("#a") ${add} addClass("on") ${add}`)).toEqual([
      'warning controller-added-twice: This controller is already on the element, with the same settings: it does everything twice',
    ]);
    expect(await inEvent(`selectElement("#a") ${add} selectElement("#b") ${add}`)).toEqual([]);
  });

  test('an attribute that the element does not have', async () => {
    expect(await inEvent('selectElement("#a") getAttributesFromElement(["titel"])')).toEqual([
      "warning unknown-field: '#a' has no attribute 'titel'. Did you mean: title?",
    ]);
    expect(
      await inEvent(
        'selectElement("#a") setElementAttributes({ "data-n": "1" }) getAttributesFromElement(["data-n", "aria-label", "title"])'
      )
    ).toEqual([]);
  });
});
