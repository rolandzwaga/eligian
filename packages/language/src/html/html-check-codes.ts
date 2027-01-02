/** The codes of the HTML check (spec 072, html-check.ts) */
export const HTML_CODES = [
  'html-invalid',
  'html-duplicate-id',
  'html-script',
  'html-attribute',
  'html-target-missing',
] as const;
export type HtmlCode = (typeof HTML_CODES)[number];
