import type { A11yCode } from './a11y-codes.js';

/** A finding in a layout, an HTML import or a stylesheet, by its place in the text of the file */
export interface A11yFinding {
  readonly code: A11yCode;
  readonly message: string;
  readonly file: string;
  readonly start: number;
  readonly end: number;
  /** What to write there instead, when there is one right answer */
  readonly newText?: string;
}
