/** A completed name replaces the whole string, not the word at the cursor (audit F016). */

import { describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import type { TextEdit } from 'vscode-languageserver-types';
import { createTestContext } from './test-helpers.js';

const ctx = createTestContext();

const HEADER = `extensions "./host.ts" { renderer Globe  choreography FadeIn }
`;

/** The line with the item applied; the cursor is at `|` */
async function complete(line: string, label: string): Promise<string | undefined> {
  const before = `${HEADER}action a() [\n  setParameter("sun-light.x", 1)\n`;
  const code = line.startsWith('route')
    ? `${HEADER}timeline "t" in "#s" using raf {\n${line}\n}`
    : `${before}${line}\n]`;
  const offset = code.indexOf('|');
  const document = await ctx.parse(code.replace('|', ''));
  const uri = document.uri.toString();
  const { LabelRegistry } = ctx.services.Eligian.labels;
  LabelRegistry.updateLabelsFile('file:///range.json', [
    { id: 'nav.home', translationCount: 1, languageCodes: ['en-US'] },
  ]);
  LabelRegistry.registerImports(uri, 'file:///range.json');
  const list = await ctx.services.Eligian.lsp.CompletionProvider?.getCompletion(document, {
    textDocument: { uri },
    position: document.textDocument.positionAt(offset),
  });
  const item = list?.items.find(candidate => candidate.label === label);
  if (item?.textEdit === undefined) return undefined;
  expect(item.filterText).toBe(label);
  const text = TextDocument.create(uri, 'eligian', 1, document.textDocument.getText());
  const applied = TextDocument.applyEdits(text, [item.textEdit as TextEdit]);
  return applied.split('\n')[code.slice(0, offset).split('\n').length - 1];
}

describe('a name in a string', () => {
  it.each([
    ['addController("LabelController", "nav.h|")', 'nav.home'],
    ['addController("LabelController", "|")', 'nav.home'],
    ['addController("LabelController", "nav.|x.y")', 'nav.home'],
    ['route "r" at 0s label key "nav.h|"', 'nav.home'],
    ['addController("Lab|elC")', 'LabelController'],
    ['addController("CanvasController", "Gl|")', 'Globe'],
    ['runChoreography("Fa|")', 'FadeIn'],
    ['animateParameter("t", "p", 0, 1, "ease|")', 'easeInQuad'],
  ])('%s: %s', async (line, label) => {
    const typed = /"[^"]*\|[^"]*"/;
    const expected = line.replace(typed, `"${label}"`);
    expect(await complete(line, label)).toBe(expected);
  });

  it('is replaced up to the cursor when the string is not closed', async () => {
    expect(await complete('addController("LabelController", "nav.h|', 'nav.home')).toBe(
      'addController("LabelController", "nav.home'
    );
  });
});
