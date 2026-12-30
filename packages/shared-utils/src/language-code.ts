/**
 * The format of a language code: 2-3 lower-case letters, a hyphen, 2-3 upper-case letters
 * (`en-US`, `nl-NL`, `fil-PH`). The compiler, the brief of the MCP server and the locale editor
 * use this one pattern; `schemas/locales-schema.json` has a copy that a test compares.
 *
 * Imported as `@eligian/shared-utils/language-code`: the package root imports `node:fs`, which
 * the locale editor's webview cannot. Keep this module free of imports.
 */
export const LANGUAGE_CODE_PATTERN = /^[a-z]{2,3}-[A-Z]{2,3}$/;

export function isLanguageCode(code: unknown): code is string {
  return typeof code === 'string' && LANGUAGE_CODE_PATTERN.test(code);
}
