import type { FileFinding } from '../html/program-markup.js';
import type { A11yCode } from './a11y-codes.js';

/** A finding in a layout, an HTML import or a stylesheet, by its place in the text of the file */
export interface A11yFinding extends FileFinding {
  readonly code: A11yCode;
}
