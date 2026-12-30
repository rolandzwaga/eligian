/**
 * Completion in the header of an event action (Feature 030): the names after
 * `on event` and after `topic`, with or without the opening quote typed.
 *
 * Langium does not complete inside a string, so the provider asks this before
 * its default completion, with the real cursor position.
 */
import type { LangiumDocument } from 'langium';
import { type CompletionItem, InsertTextFormat } from 'vscode-languageserver-protocol';
import { stringTokenRange } from '../lsp/timeline-symbols.js';
import { getEventNameCompletions, getEventTopicCompletions } from './events.js';

const NAME = '(?:"([^"]*)|([\\w-]*))$';
const EVENT_NAME = new RegExp(`^\\s*on\\s+event\\s+${NAME}`);
const TOPIC_NAME = new RegExp(`^\\s*on\\s+event\\s+"[^"]*"\\s+topic\\s+${NAME}`);
/** The rest of an event action that is there already. */
const REST_OF_HEADER = /^[ \t]*action\b|^\s*topic\b/;

/** The event or topic names at `offset`; undefined when it is not in the header of an event action. */
export function eventHeaderCompletions(
  document: LangiumDocument,
  offset: number
): CompletionItem[] | undefined {
  const text = document.textDocument.getText();
  const before = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
  const eventName = EVENT_NAME.exec(before);
  const match = eventName ?? TOPIC_NAME.exec(before);
  if (!match) return undefined;

  const [, inString, word = ''] = match;
  const range =
    inString === undefined
      ? {
          start: document.textDocument.positionAt(offset - word.length),
          end: document.textDocument.positionAt(offset),
        }
      : stringTokenRange(document, offset, inString);
  const nameOnly = (item: CompletionItem): CompletionItem => ({
    ...item,
    insertText: undefined,
    insertTextFormat: InsertTextFormat.PlainText,
    filterText: inString === undefined ? item.label : `"${item.label}"`,
    textEdit: { range, newText: `"${item.label}"` },
  });

  if (!eventName) return getEventTopicCompletions().map(nameOnly);
  // An event action that is there keeps its name, parameters and body
  if (REST_OF_HEADER.test(text.slice(document.textDocument.offsetAt(range.end)))) {
    return getEventNameCompletions().map(item => ({ ...nameOnly(item), detail: 'Event' }));
  }
  return getEventNameCompletions().map(item => ({
    ...nameOnly(item),
    insertTextFormat: InsertTextFormat.Snippet,
    textEdit: { range, newText: (item.insertText ?? '').replace(/^on event /, '') },
  }));
}
