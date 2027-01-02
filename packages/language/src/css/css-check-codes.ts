/** The codes of the CSS check (css-check.ts, not in the package root: css-tree is large) */
export const CSS_CODES = [
  'css-unknown-property',
  'css-invalid-value',
  'css-unknown-at-rule',
  'css-unknown-media-feature',
  'css-unused-class',
  'css-unknown-variable',
  'css-unknown-animation',
  'css-class-without-animation',
] as const;
export type CssCode = (typeof CSS_CODES)[number];
