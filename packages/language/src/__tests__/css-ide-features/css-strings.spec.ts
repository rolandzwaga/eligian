/** Hover, completion, Go to Definition and validation agree on where a class or selector stands. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { TextEdit } from 'vscode-languageserver-protocol';
import { parseCSS } from '../../css/css-parser.js';
import { didYouMeanCodeActions } from '../../css/did-you-mean-fix.js';
import { cssDefinitions } from '../../lsp/css-navigation.js';
import { createTestContext, hoverContentsText, type TestContext } from '../test-helpers.js';

const CSS = 'file:///project/main.css';
const THEME = 'file:///project/theme.css';

const program = (action: string, event = 'at 0s..1s a()', container = '#hero') =>
  `styles "./main.css"
action show(sel) [ selectElement(sel) ]
action a() [ ${action} ]
timeline "m" in "${container}" using raf { ${event} }`;

/** The program with `|` at the cursor in each place; `name` is what stands there. */
const PLACES = [
  ['an operation', program('selectElement("#hero .b|tn")'), 'btn'],
  ['a class name', program('selectElement("#hero") addClass("b|tn")'), 'btn'],
  ['`with`', program('with "#hero .b|tn" { addClass("btn") }'), 'btn'],
  ['an action parameter', program('show("#he|ro")'), 'hero'],
  ['`target`', program('log("x")', 'at 0s..1s target "#he|ro" a()'), 'hero'],
  ['an interaction', program('on click ".b|tn" pause'), 'btn'],
  ['a container', program('log("x")', 'at 0s..1s a()', '#he|ro'), 'hero'],
] as const;

describe('class and selector strings', () => {
  let ctx: TestContext;
  let count = 0;
  beforeAll(() => {
    ctx = createTestContext();
    const css = parseCSS('.btn { color: red }', THEME);
    const own = parseCSS('\n\n#hero { color: blue }', CSS);
    // As if main.css has `@import "theme.css"`
    ctx.services.Eligian.css.CSSRegistry.updateCSSFile(CSS, {
      ...own,
      classes: css.classes,
      classLocations: css.classLocations,
      classRules: css.classRules,
    });
  });

  async function open(source: string) {
    const document = await ctx.parse(source.replace('|', ''), {
      documentUri: `file:///project/p${count++}.eligian`,
    });
    const uri = document.uri.toString();
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    const position = document.textDocument.positionAt(source.indexOf('|'));
    return { document, params: { textDocument: { uri }, position } };
  }

  it.each(PLACES)(
    'hover and definition in %s name the file of the rule',
    async (_p, source, name) => {
      const { document, params } = await open(source);
      const [file, line] = name === 'btn' ? [THEME, 1] : [CSS, 3];
      const hover = await ctx.services.Eligian.lsp.HoverProvider?.getHoverContent(document, params);
      expect(hover && hoverContentsText(hover.contents)).toContain(`${file}:${line}`);
      const [link] = cssDefinitions(ctx.services.Eligian, document, params.position) ?? [];
      expect([link?.targetUri, (link?.targetRange.start.line ?? 0) + 1]).toEqual([file, line]);
    }
  );

  it.each(PLACES)('completion in %s', async (_place, source, name) => {
    const { document, params } = await open(source);
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, params);
    const item = list?.items.find(({ label }) => label === name);
    expect(item?.detail).toMatch(/^CSS/);
  });

  it.each([
    ['.btm', '.btn'],
    ['#hera', '#hero'],
    ['div#hera.btn', 'div#hero.btn'],
  ])('a typo in a container has a fix: %s', async (typo, correct) => {
    const { document } = await open(program('log("x")', 'at 0s..1s a()', typo));
    const [fix] = didYouMeanCodeActions(document, document.diagnostics ?? []);
    const [edit] = (fix?.edit?.changes?.[document.uri.toString()] ?? []) as TextEdit[];
    const { textDocument } = document;
    const text = textDocument.getText();
    expect(
      text.slice(0, textDocument.offsetAt(edit.range.start)) +
        edit.newText +
        text.slice(textDocument.offsetAt(edit.range.end))
    ).toBe(program('log("x")', 'at 0s..1s a()', correct));
  });
});
