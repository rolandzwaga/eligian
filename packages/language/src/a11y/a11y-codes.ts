/** The codes of the accessibility check (spec 065 phase 2, a11y-check.ts) */
export const A11Y_CODES = [
  'a11y-image-without-alt',
  'a11y-control-without-name',
  'a11y-click-target-not-operable',
  'a11y-motion-without-reduced',
  'a11y-focus-outline-removed',
  'a11y-focus-in-timed-range',
] as const;
export type A11yCode = (typeof A11Y_CODES)[number];
