/** `text` without one byte order mark at its start: editors on Windows write it, parsers refuse it. */
export const stripBom = (text: string): string =>
  text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

/** The value in the text of a JSON file. Throws when it is not JSON. */
export const parseJsonFile = (text: string): unknown => JSON.parse(stripBom(text));
