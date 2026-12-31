/**
 * Message-name completion (spec 067): the messages of the document, its own and the imported
 * ones, after `send` and after `on message`.
 */
import type { LangiumDocument } from 'langium';
import {
  type CompletionItem,
  CompletionItemKind,
  InsertTextFormat,
  type Range,
} from 'vscode-languageserver';
import type { MessageDeclaration } from '../generated/ast.js';
import { messageSignature, type VisibleMessage } from '../utils/message-scope.js';
import { endsInOpenString } from '../utils/string-utils.js';

const SEND = /(?<![\w.$@])send\s+(\w*)$/;
const ON_MESSAGE = /^\s*on\s+message\s+(\w*)$/;
const COMMENT = /(?:^|\s)\/\/|^\s*\/?\*/;

/** `(${1:answer})`: the arguments, or the parameters of a handler, to fill in. */
const placeholders = ({ parameters }: MessageDeclaration, first: number): string =>
  `(${parameters.map(({ name }, index) => `\${${index + first}:${name}}`).join(', ')})`;

/** The messages at `offset`; undefined when no message is written there. */
export function messageNameCompletions(
  document: LangiumDocument,
  offset: number,
  messages: () => readonly VisibleMessage[]
): CompletionItem[] | undefined {
  const text = document.textDocument.getText();
  const before = text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset);
  const handler = ON_MESSAGE.exec(before);
  const match = handler ?? SEND.exec(before);
  if (!match || endsInOpenString(before) || COMMENT.test(before)) return undefined;

  const start = offset - match[1].length;
  const end = offset + (/^\w*/.exec(text.slice(offset))?.[0].length ?? 0);
  const range: Range = {
    start: document.textDocument.positionAt(start),
    end: document.textDocument.positionAt(end),
  };
  // A call or handler that is there keeps its arguments or name and body
  const rest = text.slice(end);
  const nameOnly = handler ? /^[ \t]*action\b/.test(rest) : /^\s*\(/.test(rest);
  const items = messages().map(({ name, message }) => {
    const snippet = handler
      ? `${name} action \${1:on${name[0].toUpperCase()}${name.slice(1)}}${placeholders(message, 2)} [\n  $0\n]`
      : `${name}${placeholders(message, 1)}`;
    return {
      label: name,
      kind: CompletionItemKind.Event,
      detail: `${messageSignature(message, name)}${message.kept ? ' kept' : ''}`,
      insertTextFormat: nameOnly ? InsertTextFormat.PlainText : InsertTextFormat.Snippet,
      textEdit: { range, newText: nameOnly ? name : snippet },
    };
  });
  return items.length > 0 ? items : undefined;
}
