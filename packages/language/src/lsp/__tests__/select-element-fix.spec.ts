/**
 * `selectElementFix`: the edit of the 'Insert selectElement(…)' / 'Add target …'
 * quick fix as a pure function of document + diagnostic (spec 058, FR-013).
 */
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import { type CodeAction, CodeActionKind, type Diagnostic } from 'vscode-languageserver-protocol';
import {
  createTestContext,
  setupCSSRegistry,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';
import { selectElementCodeActions, selectElementFix } from '../select-element-fix.js';

const BLOCK = 'timeline "t" in "#stage" using raf { at 0s..1s [ ] [ addClass("x") ] }';
const TARGET = `action show(sel) [ addClass("on") ]
timeline "t" in "#stage" using raf { at 0s..1s show("#a") }`;

describe('selectElementFix', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function load(code: string) {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: ['x', 'on'], ids: ['stage', 'a'] });
    const { document } = await ctx.parseAndValidate(`styles "./styles.css"\n${code}`);
    expect(document.parseResult.parserErrors).toHaveLength(0);
    const diagnostics = (document.diagnostics ?? []) as Diagnostic[];
    return { document: document as LangiumDocument, diagnostics };
  }

  function selectedElementDiagnostic(diagnostics: readonly Diagnostic[]): Diagnostic {
    const diagnostic = diagnostics.find(
      d => d.code === 'missing-dependency' && messageText(d.message).includes("'selectedElement'")
    );
    expect(diagnostic).toBeDefined();
    return diagnostic!;
  }

  it('block branch', async () => {
    const { document, diagnostics } = await load(BLOCK);
    const fix = selectElementFix(document, selectedElementDiagnostic(diagnostics));
    expect(fix).toBeDefined();
    expect(fix!.range.start).toEqual(fix!.range.end);
    expect(fix!.newText.startsWith('selectElement(')).toBe(true);
    expect(fix!.title.startsWith('Insert selectElement(')).toBe(true);
  });

  it.each([
    ['an `at` event', 'at 0s..1s [ selectElement("#a") ] [ addClass("x") ]', '"#a"'],
    ['a sequence item', 'sequence { for 1s [ selectElement("#a") ] [ addClass("x") ] }', '"#a"'],
    ['a stagger', 'stagger 1s [1] for 1s [ selectElement("#a") ] [ addClass("x") ]', '"#a"'],
    [
      '`each` / `then`',
      'sequence each [ selectElement("#a") ] then [ addClass("x") ] { for 1s [ log("b") ] }',
      '"#a"',
    ],
    ['a constant', 'at 0s..1s [ selectElement(@box) ] [ addClass("x") ]', '@box'],
    [
      'a local constant',
      'at 0s..1s [ const own = "#a" selectElement(@own) ] [ addClass("x") ]',
      '""',
    ],
    [
      'the nearest in the same block',
      'at 0s..1s [ if (@box == "") { selectElement("#a") } addClass("x") ] [ selectElement("#stage") ]',
      '"#a"',
    ],
  ])('the selection of %s', async (_name, event, selector) => {
    const { document, diagnostics } = await load(
      `const box = "#a"\ntimeline "t" in "#stage" using raf { ${event} }`
    );
    const diagnostic = diagnostics.find(d => messageText(d.message).includes("'selectedElement'"));
    expect(selectElementFix(document, diagnostic!)?.title).toBe(
      `Insert selectElement(${selector})`
    );
  });

  it.each([
    ['a sequence item', 'sequence { show("#a") for 2s }'],
    ['`stagger … with`', 'stagger 1s ["#a"] with show() for 1s'],
    ['`run` of an interaction', 'on enter [ on click "#a" run show("#a") ]'],
  ])('offers nothing for %s: there is no list to insert into (F007)', async (_name, body) => {
    const { document, diagnostics } = await load(
      `action show(sel) [ addClass("on") ]\ntimeline "t" in "#stage" using raf { ${body} }`
    );
    expect(diagnostics.map(each => selectElementFix(document, each))).toEqual(
      diagnostics.map(() => undefined)
    );
  });

  it('target branch', async () => {
    const { document, diagnostics } = await load(TARGET);
    const diagnostic = diagnostics.find(d => messageText(d.message).includes("'selectedElement'"));
    expect(diagnostic).toBeDefined();
    const fix = selectElementFix(document, diagnostic!);
    expect(fix).toBeDefined();
    expect(fix!.title.startsWith('Add target')).toBe(true);
    expect(fix!.newText).toContain('target "');
    expect(fix!.range.start).toEqual(fix!.range.end);
  });

  it('code actions unchanged', async () => {
    for (const code of [BLOCK, TARGET]) {
      const { document, diagnostics } = await load(code);
      const expected: CodeAction[] = diagnostics.flatMap(diagnostic => {
        const fix = selectElementFix(document, diagnostic);
        if (!fix) return [];
        return [
          {
            title: fix.title,
            kind: CodeActionKind.QuickFix,
            diagnostics: [diagnostic],
            isPreferred: true,
            edit: {
              changes: {
                [document.uri.toString()]: [{ range: fix.range, newText: fix.newText }],
              },
            },
          },
        ];
      });
      expect(expected.length).toBeGreaterThan(0);
      expect(selectElementCodeActions(document, diagnostics)).toEqual(expected);
    }
  });

  it('no fix for other diagnostics', async () => {
    const { document, diagnostics } = await load(
      'timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#a") addClas("x") ] }'
    );
    const unknown = diagnostics.find(d => d.code === 'unknown_operation');
    expect(unknown).toBeDefined();
    expect(selectElementFix(document, unknown!)).toBeUndefined();
  });
});
