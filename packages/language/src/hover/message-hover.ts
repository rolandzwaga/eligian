import type { CommentProvider } from 'langium';
import type { Hover } from 'vscode-languageserver';
import type { MessageDeclaration } from '../generated/ast.js';
import { extractJSDoc } from '../jsdoc/jsdoc-extractor.js';
import { createMarkdownHover } from '../utils/hover-utils.js';
import { MarkdownBuilder } from '../utils/markdown-builder.js';
import { messageSignature } from '../utils/message-scope.js';

/** The hover on a message, at its declaration and where it is sent, received or imported. */
export function buildMessageHover(message: MessageDeclaration, comments: CommentProvider): Hover {
  const builder = new MarkdownBuilder()
    .heading(3, `Message: ${message.name}`)
    .blank()
    .text(`\`${messageSignature(message)}\``)
    .blank();
  const description = extractJSDoc(message, comments)?.description;
  if (description) builder.text(description).blank();
  builder.text(
    `\`send ${message.name}(…)\` sends it to the other presentations on the channel, not to this one; there \`on message ${message.name} action …\` receives it. One more parameter of that action is the sender: an anonymous text that is the same for every message of one presentation.`
  );
  builder
    .blank()
    .text(
      message.kept
        ? '**kept**: a presentation that opens later receives the last one too, and a seek sends it as well.'
        : 'A presentation that opens later does not receive it (`kept` changes that), and a seek does not send it.'
    );
  return createMarkdownHover(builder.build());
}
