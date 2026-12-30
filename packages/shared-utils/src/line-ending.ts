/** The line ending of `text`: CRLF when it holds one, else LF. */
export const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

/** `text` with `eol` as every line ending. */
export const withEol = (text: string, eol: string): string => text.replace(/\r?\n/g, eol);
