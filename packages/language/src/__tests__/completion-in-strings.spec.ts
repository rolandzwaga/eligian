/** What an accepted completion replaces when the cursor is inside a string that has text already. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { TextEdit } from 'vscode-languageserver-protocol';
import { createTestContext, setupCSSRegistry, type TestContext } from './test-helpers.js';

const program = (statement: string) => `styles "./styles.css"
timeline "My Chapter One" in "#stage" using raf {
  route "part two" at 0s
  on enter [
    ${statement}
  ]
}`;

describe('completion inside a string', () => {
  let ctx: TestContext;
  beforeAll(() => {
    ctx = createTestContext();
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: ['btn'], ids: ['stage', 'hero'] });
  });

  it.each([
    ['on click "#a" navigate "|My Chapter One"', 'My Chapter One'],
    ['on click "#a" navigate "My |Chapter One"', 'My Chapter One'],
    ['on click "#a" navigate "|"', 'My Chapter One'],
    ['on click "#a" navigate to route "|part two"', 'part two'],
    ['on click "#a" navigate to route "part |two" play', 'part two'],
    ['navigateToRoute("pa|rt two")', 'part two'],
    ['on key "Arrow|Right" pause', 'ArrowLeft'],
    ['selectElement("#he|ro .btn")', 'hero'],
    ['selectElement("#| .btn")', 'hero'],
    ['selectElement("#he|")', 'hero'],
    ['selectElement("#hero .b|tn:hover")', 'btn'],
  ])('%s', async (statement, label) => {
    const source = program(statement);
    const offset = source.indexOf('|');
    const document = await ctx.parse(source.replace('|', ''));
    const uri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
    const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
      textDocument: { uri },
      position: document.textDocument.positionAt(offset),
    });
    const edit = list?.items.find(item => item.label === label)?.textEdit as TextEdit;
    const text = document.textDocument.getText();
    const { start, end } = edit.range;
    const result =
      text.slice(0, document.textDocument.offsetAt(start)) +
      edit.newText +
      text.slice(document.textDocument.offsetAt(end));

    // Each accepted name completes or repeats the one that is there; the rest stays
    const expected = statement.replace(
      /"([^"]*)\|([^"]*)"/,
      (_all, before: string, after: string) => {
        if (/^#/.test(before)) {
          const typed = /[\w-]*$/.exec(before)?.[0] ?? '';
          return `"${before.slice(0, before.length - typed.length)}${label}${after.replace(/^[\w-]*/, '')}"`;
        }
        return `"${label}"`;
      }
    );
    expect(result).toBe(program(expected));
    expect((await ctx.parse(result)).parseResult.parserErrors).toEqual([]);
  });
});
