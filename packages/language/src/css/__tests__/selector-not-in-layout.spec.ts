/** Names in a selector that the CSS has, and that no element ever gets (spec 071, phase 5). */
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

  async function warnings(program: string, layout: string | null = LAYOUT) {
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
    const diagnostics = document.diagnostics ?? [];
    expect(diagnostics.filter(d => d.severity === DiagnosticSeverity.Error)).toEqual([]);
    return diagnostics
      .filter(d => d.code === 'selector_not_in_layout')
      .map(d => `${d.range.start.line}: ${/'([^']+)'/.exec(messageText(d.message))?.[1]}`);
  }

  const PROGRAM = `action show(sel) [ selectElement(sel) addClass("on") ]
timeline "t" in "#stage" using raf {
  at 0s..1s target "#runtime" [ addClass("on") ]
  at 1s..2s show(".made")
  at 2s..3s show("#a")
  at 3s..4s [ selectElement("#runtime") ]
}`;

  test('ids and classes, also through action parameters', async () => {
    expect(await warnings(PROGRAM)).toEqual(['3: #runtime', '4: .made', '6: #runtime']);
  });

  test('nothing to compare with without a layout', async () => {
    expect(await warnings(PROGRAM, null)).toEqual([]);
  });

  test('the setting of the type check turns it off', async () => {
    const { Settings } = ctx.services.Eligian.validation;
    Settings.types = false;
    expect(await warnings(PROGRAM)).toEqual([]);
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
    expect(
      await warnings(`timeline "t" in "#stage" using raf { at 0s..1s [ ${steps} ] [ ] }`)
    ).toEqual([]);
  });
});
