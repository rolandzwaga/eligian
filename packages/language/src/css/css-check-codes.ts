/** The codes of the CSS check (css-check.ts, a bundle of its own: css-tree is large) */
export const CSS_CODES = [
  'css-unknown-property',
  'css-invalid-value',
  'css-unknown-at-rule',
  'css-unknown-media-feature',
  'css-unused-class',
] as const;
export type CssCode = (typeof CSS_CODES)[number];
