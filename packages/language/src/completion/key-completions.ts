/**
 * Completion of key names after `on key` (with or without the opening quote
 * typed): `on key "|" seek intro.end`.
 */
import type { LangiumDocument } from 'langium';
import { type CompletionItem, CompletionItemKind } from 'vscode-languageserver-protocol';
import { stringTokenRange } from '../lsp/timeline-symbols.js';
import { KEY_COMPLETIONS } from '../utils/key-names.js';

export function keyNameCompletions(
  document: LangiumDocument,
  offset: number
): CompletionItem[] | undefined {
  const text = document.textDocument.getText();
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const match = /\bon\s+key\s+(?:"([^"]*))?$/.exec(text.slice(lineStart, offset));
  if (!match) return undefined;
  const range = stringTokenRange(document, offset, match[1]);
  return [...KEY_COMPLETIONS].map(([key, description], index) => ({
    label: key,
    kind: CompletionItemKind.Constant,
    detail: description,
    sortText: `0_${String(index).padStart(3, '0')}`,
    filterText: `"${key}"`,
    textEdit: { range, newText: `"${key}"` },
  }));
}
