/**
 * Completion of a whole string: names such as `nav.home` or `fade-in` are more than the word at the
 * cursor, which is all an editor replaces without a range (audit F016: `"nav.h|"` became
 * `"nav.nav.home"`).
 */
import type { LangiumDocument } from 'langium';
import type { CompletionItem } from 'vscode-languageserver';
import { stringTokenRange } from '../lsp/timeline-symbols.js';
import { openStringStart } from '../utils/string-utils.js';

/** The items replace what is between the quotes; outside a string they stay as they are. */
export function replacingString(
  document: LangiumDocument,
  offset: number,
  items: CompletionItem[]
): CompletionItem[] {
  const { textDocument } = document;
  const text = textDocument.getText();
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1;
  const open = openStringStart(text.slice(lineStart, offset));
  if (open === undefined) return items;

  const start = lineStart + open + 1;
  const quote = text[start - 1];
  const token = stringTokenRange(document, offset, text.slice(start, offset), quote);
  const tokenEnd = textDocument.offsetAt(token.end);
  const end = tokenEnd > offset && text[tokenEnd - 1] === quote ? tokenEnd - 1 : tokenEnd;
  const range = { start: textDocument.positionAt(start), end: textDocument.positionAt(end) };
  return items.map(item => ({
    ...item,
    filterText: item.label,
    textEdit: { range, newText: item.label },
  }));
}
