/**
 * The text of an LSP diagnostic message.
 *
 * Since LSP 3.18 (`vscode-languageserver-types` 3.18, Langium 4.4) a diagnostic's `message`
 * is `string | MarkupContent`. Eligian's validators only produce strings; this reads either
 * form as text, so code that matches on a message keeps working on a Markdown one.
 */
import type { MarkupContent } from 'vscode-languageserver';

export const messageText = (message: string | MarkupContent): string =>
  typeof message === 'string' ? message : message.value;
