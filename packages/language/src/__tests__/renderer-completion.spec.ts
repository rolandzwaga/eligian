/**
 * Renderer-name completion (spec 060 phase 3, FR-008, SC-008).
 *
 * At argument 1 of `addController("CanvasController", …)` the renderers declared in the
 * program's `extensions` import are offered first, quoted outside a string and bare
 * inside one, also in an unterminated string at the end of the file. No other position
 * offers them, and nothing is offered when no renderer is declared.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { CompletionItem, CompletionParams, TextEdit } from 'vscode-languageserver';
import { createTestContext, type TestContext } from './test-helpers.js';

const DECL = 'extensions "./h.ts" {\n  renderer Moon\n  renderer Globe\n}';

/** `call` in the init block of a program, the cursor marked by `|`. */
function inInit(call: string, declarations = DECL): string {
  return `${declarations}\ninit [\n  selectElement("#stage")\n  ${call}\n]\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#stage") ]\n}`;
}

/** An init block whose text ends at the cursor (no later quote or paren in the file). */
function atEnd(call: string): string {
  return `${DECL}\ninit [\n  selectElement("#stage")\n  ${call}|`;
}

function insertedText(item: CompletionItem | undefined): string | undefined {
  return item?.insertText ?? (item?.textEdit as TextEdit | undefined)?.newText;
}

const rendererItems = (items: CompletionItem[]): CompletionItem[] =>
  items.filter(item => item.detail === 'renderer');

describe('renderer-name completion', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContext();
  });

  async function prepare(code: string) {
    const cursor = code.indexOf('|');
    const text = code.slice(0, cursor) + code.slice(cursor + 1);
    const uri = `file:///test/renderer-completion-${counter++}.eligian`;
    const document = await ctx.parse(text, { documentUri: uri });
    const params: CompletionParams = {
      textDocument: { uri },
      position: document.textDocument.positionAt(cursor),
    };
    return { document, params };
  }

  async function completeAt(code: string): Promise<CompletionItem[]> {
    const { document, params } = await prepare(code);
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, params);
    return list?.items ?? [];
  }

  it('quoted names at argument 1', async () => {
    const items = await completeAt(inInit('addController("CanvasController", |)'));

    expect(items[0].label).toBe('Globe');
    expect(items[1].label).toBe('Moon');
    expect(items[0].detail).toBe('renderer');
    expect(items[1].detail).toBe('renderer');
    expect(insertedText(items[0])).toBe('"Globe"');
  });

  it('inside a string', async () => {
    const items = await completeAt(inInit('addController("CanvasController", "|")'));

    expect(items.slice(0, 2).map(item => item.label)).toEqual(['Globe', 'Moon']);
    expect(rendererItems(items).map(item => item.label)).toEqual(['Globe', 'Moon']);
    expect(insertedText(items[0])).toBe('Globe');
  });

  it('unterminated string at the end of the file', async () => {
    const items = await completeAt(atEnd('addController("CanvasController", "G'));

    expect(items.slice(0, 2).map(item => item.label)).toEqual(['Globe', 'Moon']);
    expect(rendererItems(items).map(item => item.label)).toEqual(['Globe', 'Moon']);
    expect(insertedText(items[0])).toBe('Globe');
    expect(insertedText(items[1])).toBe('Moon');
  });

  it.each([
    ['argument 2', 'addController("CanvasController", "Globe", |)'],
    ['LottieController', 'addController("LottieController", |)'],
  ])('none at %s', async (_name, call) => {
    const items = await completeAt(inInit(call));

    expect(rendererItems(items)).toEqual([]);
  });

  it('no renderer declared', async () => {
    const items = await completeAt(inInit('addController("CanvasController", |)', ''));

    expect(rendererItems(items)).toEqual([]);
  });
});
